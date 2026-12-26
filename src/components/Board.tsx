import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { BoardView } from '../play/boardView';
import { FENCE } from '../play/layout';
import type { Blocked, Munch, Run } from '../play/session';
import type { SheepPose } from '../play/sheepPose';
import { STARTER_LOOK } from '../theme/cosmetics';
import type { Look } from '../theme/cosmetics';
import { Cell } from './Cell';
import { FenceBack, FenceFront } from './Fence';
import { Sheep } from './Sheep';
import { Clippings, useTilePops } from './TilePops';

interface Props {
  board: BoardView;
  cell: number;
  run: Run | null;
  onRunEnd: (runId: number) => void;
  /** The session's munch mark: the sheep that just ate munches. Default: none. */
  munch?: Munch | null;
  /** The session's blocked mark: the sheep that could not move nudges. Default: none. */
  blocked?: Blocked | null;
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
  /** Drawn over the tiles and sheep, clipped to the paper's rounded corners. */
  overlay?: ReactNode;
}

/** How far the paper reaches outside the grid, and its corner radius there. */
const RIM = 2;
const PAPER_RADIUS = 6;
/** How every sheep starts a field. */
const START_POSE: SheepPose = { size: 'thin', side: 'left' };

/**
 * The fenced grid. Tiles are drawn row by row from the top, so tall grass overlaps the
 * cell above it; sheep are positioned absolutely over every tile. Labels follow the
 * committed state at once, but during a run each eaten tile keeps its old picture until
 * the sheep reaches it, then pops (`useTilePops`; at once under Reduce Motion). Paint
 * order: far fence, paper, near fence, tiles, clippings, sheep, overlay.
 * Nothing but the overlay clips: the fence is drawn outside the board's own box,
 * and seed heads in the top row cross it.
 * Not an accessibility element itself, so every cell and sheep stays visible to
 * Maestro.
 */
export function Board({
  board,
  cell,
  run,
  onRunEnd,
  munch = null,
  blocked = null,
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
  const { tiles, live, clocks } = useTilePops(board, run, cell, look.paddock.id);
  return (
    <View
      testID={testID}
      style={[
        styles.board,
        { width: innerW + 2 * FENCE, height: innerH + 2 * FENCE },
      ]}
    >
      <FenceBack id={look.fence.id} width={innerW} height={innerH} />
      <View
        style={[
          styles.paper,
          {
            width: innerW + 2 * RIM,
            height: innerH + 2 * RIM,
            backgroundColor: look.paddock.paper,
          },
        ]}
      />
      <FenceFront id={look.fence.id} width={innerW} height={innerH} />
      <View style={[styles.grid, { width: innerW, height: innerH }]}>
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
            tile={tiles[c.p]}
            clocks={clocks}
          />
        ))}
        <Clippings live={live} clocks={clocks} cell={cell} cols={board.width} paddock={look.paddock} />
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
              blocked={blocked}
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
  board: {
    padding: FENCE,
  },
  paper: {
    position: 'absolute',
    left: FENCE - RIM,
    top: FENCE - RIM,
    borderRadius: PAPER_RADIUS,
    pointerEvents: 'none',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    // Follows the paper's corners where they pass the grid.
    borderRadius: PAPER_RADIUS - RIM,
    overflow: 'hidden',
    pointerEvents: 'none',
  },
});

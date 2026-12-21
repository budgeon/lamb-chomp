import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { BoardView } from '../play/boardView';
import { FENCE } from '../play/layout';
import type { Run } from '../play/session';
import { STARTER_LOOK } from '../theme/cosmetics';
import type { Look } from '../theme/cosmetics';
import { Cell } from './Cell';
import { Sheep } from './Sheep';

interface Props {
  board: BoardView;
  cell: number;
  run: Run | null;
  onRunEnd: (runId: number) => void;
  /** VoiceOver `activate` on a two-sheep field's sheep: choose that sheep. */
  onSelect?: (i: number) => void;
  /** False once the field is failed or cleared: the selected sheep stops bobbing (A5). */
  playable?: boolean;
  /** Equipped sheep, fence and paddock colours. Default: the starters (today's palette). */
  look?: Look;
  /** Default `board`; the shop preview gives its own. */
  testID?: string;
  /** The cleared-field celebration: every sheep hops once (never set under Reduce Motion). */
  celebrate?: boolean;
  /** Drawn over the tiles and sheep as the grid's last child, so the fence clips it. */
  overlay?: ReactNode;
}

/**
 * The fenced grid. Tiles render from the committed state; sheep are positioned
 * absolutely over them. Not an accessibility element itself, so every cell and
 * sheep stays visible to Maestro.
 */
export function Board({
  board,
  cell,
  run,
  onRunEnd,
  onSelect,
  playable = true,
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
          backgroundColor: look.paddock.soil,
        },
      ]}
    >
      <View style={[styles.grid, { width: innerW, height: innerH }]}>
        {board.cells.map((c) => (
          <Cell
            key={c.p}
            kind={c.kind}
            paddock={look.paddock}
            alt={(c.x + c.y) % 2 === 1}
            size={cell}
            testID={c.testID}
            label={c.label}
          />
        ))}
        {board.sheep.map((s) => (
          <Sheep
            key={s.i}
            view={s}
            skin={look.sheep}
            cell={cell}
            cols={board.width}
            run={run && run.sheep === s.i ? run : null}
            onRunEnd={onRunEnd}
            bob={s.selected && playable}
            onSelect={onSelect}
            hop={celebrate}
          />
        ))}
        {overlay}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fence: {
    borderWidth: FENCE,
    borderRadius: 14,
    overflow: 'hidden',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
});

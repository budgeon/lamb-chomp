/**
 * Tile pop: when each eaten tile changes its picture, how the old picture
 * shrinks, how the clippings fly, and which pictures a cell holds meanwhile.
 *
 * Pure data for `Board`'s tiles. No React, React Native or timers.
 *
 * A move is committed at the swipe, so the board already shows the end of the
 * run. The pops put the old pictures back on top until the sheep gets there.
 * `advancePops` compares the last state with the board now and is called on
 * every render; `endPops` is called once, when a run's clock has finished.
 *
 * Clocks: each run counts milliseconds from `clockBase(run.id)` on clock
 * `run.id % CLOCKS`. The values are absolute, so a clock left over from an
 * earlier run always reads as "not yet" for a later one.
 *
 * Layers: a cell's pictures, bottom first. The bottom one shows the committed
 * kind and appears at its `in` cue. Each older one keeps the kind it had, and
 * from its `out` cue it shrinks away over the one below. A layer keeps its key,
 * so its image view is never replaced while it can be seen.
 *
 * Undo and restart look the same as a run end from here (`run` is null). They
 * are told apart by whether the last run still stands: its sheep is still on
 * its end cell, and every popping tile has the kind its pop left it.
 *
 * `shrinkAt` and `clippingAt` run on the UI thread inside an animated style, so
 * they carry the 'worklet' directive. See `chew.ts` for what that allows.
 */
import type { BoardView, CellKind } from './boardView';
import { BITE_LEAD } from './chew';
import { STEP_MS } from './session';
import type { Run } from './session';

/** How long the old picture shrinks and how long the clippings fly, both from the bite moment. */
export const POP = { shrinkMs: 260, clippingMs: 340 } as const;

/**
 * Number of clocks. A pop outlasts its run by at most 312 ms (a bite on the last
 * step) and a run lasts at least 70 ms, so at most 1 + ceil(312 / 70) runs are
 * popping at once.
 */
export const CLOCKS = 6;

/** Clock distance between two runs in ms; far longer than any run with its pops. */
const CLOCK_SPAN = 10_000;

/** The approved mock-up's cell size. Every length below is a share of it. */
const MOCKUP_CELL = 66;

/** The point the old picture shrinks towards, as shares of the cell from its top left corner. */
export const SHRINK_ORIGIN = { x: 0.5, y: 66 / 76 } as const;

/** The shape of a clipping at rest; lengths are shares of the cell. `radius` rounds the top left and bottom right corners. */
export const CLIPPING_BOX = {
  top: 34 / MOCKUP_CELL,
  width: 5 / MOCKUP_CELL,
  height: 13 / MOCKUP_CELL,
  outline: 1 / MOCKUP_CELL,
  radius: 5 / MOCKUP_CELL,
} as const;

/** One clipping: `dx` and `up` in shares of the cell, `turn` in degrees, `delay` in ms after the bite. */
function clipping(dx: number, up: number, turn: number, delay: number, tall: boolean) {
  return { left: (30 + 0.35 * dx) / MOCKUP_CELL, dx: dx / MOCKUP_CELL, up: up / MOCKUP_CELL, turn, delay, tall };
}

/**
 * The clippings of one bite. `left` is where each rests, as a share of the cell.
 * `tall` marks those that take the tall grass colour when tall grass was eaten.
 */
export const CLIPPINGS = [
  clipping(-25, -19, -150, 0, true),
  clipping(24, -24, 130, 20, true),
  clipping(-12, -30, 90, 30, false),
  clipping(17, -13, -110, 45, false),
] as const;

/** How far below its rest a clipping lands, as a share of the cell. */
const LANDING = 10 / MOCKUP_CELL;
/** Share of a clipping's way that is the hop up; by then it has gone 0.7 of the way across and turned 0.55 of its turn. */
const HOP = { share: 0.45, across: 0.7, turned: 0.55 } as const;

/** Which clock, and its absolute value in ms when this happens. */
export interface Cue {
  slot: number;
  at: number;
}

export interface TileLayer {
  /** Stable for as long as the layer exists. */
  key: number;
  /** The old picture's kind; omitted on the bottom layer, which shows the committed kind. */
  kind?: CellKind;
  /** Unseen before this. */
  in?: Cue;
  /** Shrinks from this (`shrinkAt`). */
  out?: Cue;
  /** Unseen from this, at once. */
  cut?: Cue;
}

export interface TilePop {
  /** The latest run that changed this tile. */
  run: number;
  /** Bottom first; never empty. */
  layers: readonly TileLayer[];
}

export interface LiveRun {
  id: number;
  /** Length of the run's clock in ms, counted from its base. */
  end: number;
  /** The bites that throw clippings, in path order. `tall`: tall grass was eaten. */
  bites: readonly { p: number; tall: boolean; at: Cue }[];
}

export interface Pops {
  /** The last run seen; it never plays again. */
  last: Run | null;
  /** Only tiles that have popped. A tile's object stays the same until that tile changes. */
  tiles: Readonly<Record<number, TilePop>>;
  /** Runs whose clock has not finished, oldest first. */
  live: readonly LiveRun[];
  cell: number;
  paddock: string;
}

export interface PopsInput {
  board: BoardView;
  run: Run | null;
  /** Cell size in points. */
  cell: number;
  /** Paddock id. */
  paddock: string;
  /** False under Reduce Motion: tiles change at the swipe. */
  enabled: boolean;
}

/** The value run `runId`'s clock starts from. */
export function clockBase(runId: number): number {
  return runId * CLOCK_SPAN;
}

/** The moment the sheep reaches path step `k`: the start of its head dip there. */
function cueAt(runId: number, k: number): Cue {
  return { slot: runId % CLOCKS, at: clockBase(runId) + (k + BITE_LEAD) * STEP_MS };
}

/** What a tile that a run left as `kind` was before; undefined when no run leaves that kind. */
function kindBefore(kind: CellKind): CellKind | undefined {
  switch (kind) {
    case 'soil':
      return 'grass';
    case 'grass':
      return 'tall grass';
    case 'trampled flowerbed':
      return 'flowerbed';
    default:
      return undefined;
  }
}

/** Whether `layer`, with the older layer `above` it, holds the picture of `kind`. */
function holds(layer: TileLayer, above: TileLayer | undefined, kind: CellKind): boolean {
  if (layer.kind !== undefined) return layer.kind === kind;
  return above?.kind !== undefined && above.kind === kindBefore(kind);
}

/** One layer showing `kind`: the one that already holds that picture, so it need not load again. */
function settle(tile: TilePop, kind: CellKind): TilePop {
  const { layers } = tile;
  if (layers.length === 1) return tile;
  const kept = layers.find((l, i) => holds(l, layers[i + 1], kind)) ?? layers[0];
  return { run: tile.run, layers: [{ key: kept.key }] };
}

/** Settle the tiles that `which` picks. Returns the same record when none was popping. */
function settleTiles(
  tiles: Pops['tiles'],
  kindAt: (p: number) => CellKind,
  which: (tile: TilePop) => boolean = () => true,
): Pops['tiles'] {
  const settled: Record<number, TilePop> = {};
  let changed = false;
  for (const key of Object.keys(tiles)) {
    const p = Number(key);
    settled[p] = which(tiles[p]) ? settle(tiles[p], kindAt(p)) : tiles[p];
    if (settled[p] !== tiles[p]) changed = true;
  }
  return changed ? settled : tiles;
}

/** Whether the last run was neither undone nor restarted, given what is on the board after it. */
function lastRunStands(
  pops: Pops,
  sheepAt: (i: number) => number | undefined,
  kindAt: (p: number) => CellKind,
): boolean {
  const { last, tiles } = pops;
  if (last !== null && sheepAt(last.sheep) !== last.to) return false;
  return Object.keys(tiles).every((key) => {
    const { layers } = tiles[Number(key)];
    return layers.length === 1 || holds(layers[0], layers[1], kindAt(Number(key)));
  });
}

/** Put the tiles that `run` changes under their old pictures and start its clock. */
function addRun(pops: Pops, board: BoardView, run: Run): Pops {
  const tiles: Record<number, TilePop> = { ...pops.tiles };
  const step = (run.to - run.from) / run.cells;

  /** New picture at the bottom, unseen until `cue`; the old one leaves as `leave` says. */
  const change = (p: number, cue: Cue, leave: Pick<TileLayer, 'out' | 'cut'>) => {
    const [old, ...older] = tiles[p]?.layers ?? [{ key: 0 }];
    tiles[p] = {
      run: run.id,
      layers: [
        { key: old.key + 1, in: cue },
        { ...old, kind: kindBefore(board.cells[p].kind), ...leave },
        // Still shrinking from an earlier bite: gone once this one shrinks too.
        ...older.map((l) => (l.cut ? l : { ...l, cut: cue })),
      ],
    };
  };

  const bites = run.bites.map((k) => {
    const p = run.from + step * (k + 1);
    const at = cueAt(run.id, k);
    change(p, at, { out: at });
    return { p, tall: board.cells[p].kind === 'grass', at };
  });
  const lastSteps = run.bites.slice(-1);
  if (board.cells[run.to].kind === 'trampled flowerbed') {
    // Not eaten, so no shrink and no clippings: it only changes when the sheep arrives.
    const k = run.cells - 1;
    const at = cueAt(run.id, k);
    change(run.to, at, { cut: at });
    lastSteps.push(k);
  }
  if (lastSteps.length === 0) return { ...pops, last: run };
  const end = (Math.max(...lastSteps) + BITE_LEAD) * STEP_MS + POP.clippingMs;
  return { ...pops, last: run, tiles, live: [...pops.live, { id: run.id, end, bites }] };
}

/** A newly mounted board: every tile settled. A run already under way is not played. */
export function startPops({ run, cell, paddock }: PopsInput): Pops {
  return { last: run, tiles: {}, live: [], cell, paddock };
}

/** The pops for what the board shows now. Returns `pops` itself when nothing changed. */
export function advancePops(pops: Pops, input: PopsInput): Pops {
  const { board, run, cell, paddock, enabled } = input;
  if (!enabled) {
    const empty = pops.live.length === 0 && Object.keys(pops.tiles).length === 0;
    return empty ? pops : startPops(input);
  }
  const kindNow = (p: number) => board.cells[p].kind;
  if (cell !== pops.cell || paddock !== pops.paddock) {
    return { last: run ?? pops.last, tiles: settleTiles(pops.tiles, kindNow), live: [], cell, paddock };
  }
  const sheepNow = (i: number) => board.sheep[i]?.p;
  if (run === null || run.id === pops.last?.id) {
    if (pops.live.length === 0 || lastRunStands(pops, sheepNow, kindNow)) return pops;
    return { ...pops, tiles: settleTiles(pops.tiles, kindNow), live: [] };
  }
  // A new run. An undo and this swipe can arrive in one render, so check the
  // earlier pops against the board as it was just before the run.
  const step = (run.to - run.from) / run.cells;
  const changed = new Set(run.bites.map((k) => run.from + step * (k + 1)));
  if (kindNow(run.to) === 'trampled flowerbed') changed.add(run.to);
  const kindThen = (p: number) => (changed.has(p) && kindBefore(kindNow(p))) || kindNow(p);
  const sheepThen = (i: number) => (i === run.sheep ? run.from : sheepNow(i));
  const earlier = lastRunStands(pops, sheepThen, kindThen)
    ? pops
    : { ...pops, tiles: settleTiles(pops.tiles, kindThen), live: [] };
  return addRun(earlier, board, run);
}

/**
 * Run `runId`'s clock has finished: settle its tiles, except those a later run
 * is popping. Returns `pops` itself when that run is not live.
 */
export function endPops(pops: Pops, runId: number, board: BoardView): Pops {
  if (!pops.live.some((r) => r.id === runId)) return pops;
  return {
    ...pops,
    tiles: settleTiles(
      pops.tiles,
      (p) => board.cells[p].kind,
      (tile) => tile.run === runId,
    ),
    live: pops.live.filter((r) => r.id !== runId),
  };
}

/**
 * The old picture `ms` after its bite moment: unchanged up to 0, gone from
 * `POP.shrinkMs`. Time eases by `inOut(quad)`, then the values run straight
 * between the mock-up's keyframes. UI thread.
 */
export function shrinkAt(ms: number): { opacity: number; sx: number; sy: number } {
  'worklet';
  const t = Math.min(1, Math.max(0, ms / POP.shrinkMs));
  const p = t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
  if (p < 0.5) {
    const a = p / 0.5;
    return { opacity: 1 - 0.05 * a, sx: 1 - 0.14 * a, sy: 1 - 0.38 * a };
  }
  const b = (1 - p) / 0.5;
  return { opacity: 0.95 * b, sx: 0.55 + 0.31 * b, sy: 0.1 + 0.52 * b };
}

/**
 * Clipping `i` (of `CLIPPINGS`), `ms` after its bite moment: how far it is from
 * rest (`x` and `y` as shares of the cell, y down) and its turn in degrees.
 * Unseen before 0 and from `POP.clippingMs`; at rest until its delay is over.
 * UI thread.
 */
export function clippingAt(i: number, ms: number): { opacity: number; x: number; y: number; turn: number } {
  'worklet';
  const { dx, up, turn, delay } = CLIPPINGS[i];
  if (ms < 0) return { opacity: 0, x: 0, y: 0, turn: 0 };
  const t = Math.min(1, Math.max(0, (ms - delay) / (POP.clippingMs - delay)));
  const p = Math.sin((t * Math.PI) / 2);
  if (p < HOP.share) {
    const a = p / HOP.share;
    return { opacity: 1, x: HOP.across * dx * a, y: up * a, turn: HOP.turned * turn * a };
  }
  const q = (p - HOP.share) / (1 - HOP.share);
  const b = t < 1 ? 1 - Math.cos((q * Math.PI) / 2) : 1;
  return {
    opacity: 1 - b,
    x: dx * (HOP.across + (1 - HOP.across) * b),
    y: up + (LANDING - up) * b,
    turn: turn * (HOP.turned + (1 - HOP.turned) * b),
  };
}

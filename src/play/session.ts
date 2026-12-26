/**
 * Play session reducer: the prototype's `busy` / `queued` logic as a pure
 * reducer over the rules module's `State`.
 *
 * The board changes only through `slide()` from `src/game`. Everything here is
 * bookkeeping for the run animation (which run is playing, how many cells it
 * covers) and the one-deep swipe buffer. No React, React Native or timers.
 *
 * Commit-then-animate: a swipe commits `slide()`'s result to `game` at once
 * and starts a `run`. The view animates the sheep and then dispatches
 * `runEnd` with the run's id. A swipe that arrives while a run is playing is
 * stored in `queued` (the latest one wins) and applied when the run ends,
 * unless the field is over by then.
 *
 * Undo and restart: `history` is a stack of the committed states from before
 * each counted move (the prototype's `S.hist`, without JSON snapshots; `State`
 * is immutable, so the objects themselves are kept). Undo pops one, restart
 * goes back to `start`. Both cancel the current run and drop the buffer, so a
 * late `runEnd` for the cancelled run finds `run === null` (or a newer id) and
 * is ignored. `nextRunId` is never reset, so a cancelled run's id can never
 * match a later run.
 *
 * Selection (two-sheep fields): `selected` is the sheep a swipe that starts on
 * no sheep will move. It is 0 at the start and after restart. A swipe selects
 * its sheep, also when that sheep is blocked. A swipe during a run is buffered
 * with its own sheep (`queuedSheep`) and selects it when it is applied. A
 * `select` applies at once, also during a run, and changes nothing else.
 * `movers[k]` is the sheep that made the move after `history[k]`, so undo can
 * select the sheep whose move it takes back. Selection is bookkeeping only:
 * it never changes `game`, so it never changes moves, rating or the save.
 *
 * Munch: a run that ate and did not end the field leaves `munch` behind when it
 * finishes, so the view can tell "finished" from "undone or restarted". Any
 * move, undo or restart clears it; a blocked swipe and a `select` keep it. It is
 * a mark, not a wait: `run` is already null, so swipes are applied at once.
 *
 * Blocked: a swipe that could not move its sheep leaves `blocked` behind when it is
 * applied (at once, or at the end of the run for a buffered one), so the view can
 * show it. Each one gets a new id from `nextBlockedId`, which is never reset. Any
 * move, undo or restart clears the mark; `runEnd` and `select` keep it. Like
 * `munch` it is a mark, not a wait, and it changes nothing else but `selected`.
 */
import { isCleared, parseLevel, slide } from '../game';
import type { Dir, Level, State } from '../game';
import { biteSteps } from './chew';

/** Per-cell run time in ms (prototype `STEP`). */
export const STEP_MS = 70;

export interface Run {
  /** Unique per session; `runEnd` must quote it. */
  id: number;
  /** Sheep index (scan order) that is running. */
  sheep: number;
  /** Cell index the run started from. */
  from: number;
  /** Cell index the run ended on. */
  to: number;
  /** Path length in cells (animation duration is `cells * STEP_MS`). */
  cells: number;
  /** 0-based path steps whose grass dropped in this move, ascending (the sheep's bites). */
  bites: readonly number[];
}

/** The last run ate and is over: its sheep may munch. */
export interface Munch {
  /** The finished run's id. */
  id: number;
  /** Sheep index (scan order) that ate. */
  sheep: number;
  /** Number of bites in that run (at least 1). */
  bites: number;
}

/** The last applied swipe was blocked: its sheep nudges at the obstacle. */
export interface Blocked {
  /** Unique per session. */
  id: number;
  /** Sheep index (scan order) that was swiped. */
  sheep: number;
  /** Direction of the swipe. */
  dir: Dir;
}

export interface Session {
  /** Committed state; single source of truth for rendering. */
  readonly game: State;
  /** Non-null while a run animates (prototype `busy`). */
  readonly run: Run | null;
  /** One-deep swipe buffer (prototype `queued`). */
  readonly queued: Dir | null;
  /** Next run id. Only ever grows; undo and restart never reset it. */
  readonly nextRunId: number;
  /** parseLevel(level), the target of restart. */
  readonly start: State;
  /** Committed states before each counted move, oldest first. Empty at start and after restart. */
  readonly history: readonly State[];
  /** Selected sheep (scan order). 0 at start and after restart. */
  readonly selected: number;
  /** Sheep of the buffered swipe. Non-null exactly when `queued` is non-null. */
  readonly queuedSheep: number | null;
  /** Sheep that made each counted move: `movers[k]` moved after `history[k]`. Same length as `history`. */
  readonly movers: readonly number[];
  /** Set when a run that ate finishes on an unfinished field, until the next move, undo or restart. */
  readonly munch: Munch | null;
  /** Set when a swipe is blocked, until the next move, undo or restart. */
  readonly blocked: Blocked | null;
  /** Next blocked id. Only ever grows; undo and restart never reset it. */
  readonly nextBlockedId: number;
}

export type SessionAction =
  | { type: 'swipe'; sheep: number; dir: Dir }
  | { type: 'runEnd'; runId: number }
  | { type: 'undo' }
  | { type: 'restart' }
  | { type: 'select'; sheep: number };

export function initialSession(level: Level): Session {
  const start = parseLevel(level);
  return {
    game: start,
    run: null,
    queued: null,
    nextRunId: 1,
    start,
    history: [],
    selected: 0,
    queuedSheep: null,
    movers: [],
    munch: null,
    blocked: null,
    nextBlockedId: 1,
  };
}

/**
 * Number of cells between two positions on the same row or column. Geometry
 * for the animation duration only; movement itself is decided by `slide()`.
 */
function cellsBetween(width: number, from: number, to: number): number {
  const fx = from % width;
  const fy = Math.floor(from / width);
  const tx = to % width;
  const ty = Math.floor(to / width);
  return fy === ty ? Math.abs(tx - fx) : Math.abs(ty - fy);
}

/** A finished field (failed or cleared) ignores swipes and selection. */
function isOver(s: Session): boolean {
  return s.game.failed || isCleared(s.game);
}

/**
 * Apply a swipe to an idle session. The swiped sheep becomes the selected one,
 * also when it is blocked. A blocked swipe changes only that and the `blocked` mark.
 */
function applySwipe(s: Session, sheep: number, dir: Dir): Session {
  const r = slide(s.game, sheep, dir);
  if (!r.moved) {
    return {
      ...s,
      selected: sheep,
      blocked: { id: s.nextBlockedId, sheep, dir },
      nextBlockedId: s.nextBlockedId + 1,
    };
  }
  const from = s.game.sheep[sheep];
  const to = r.state.sheep[sheep];
  return {
    game: r.state,
    run: {
      id: s.nextRunId,
      sheep,
      from,
      to,
      cells: cellsBetween(s.game.width, from, to),
      bites: biteSteps(s.game, r.state, from, to),
    },
    queued: null,
    nextRunId: s.nextRunId + 1,
    start: s.start,
    history: [...s.history, s.game],
    selected: sheep,
    queuedSheep: null,
    movers: [...s.movers, sheep],
    munch: null,
    blocked: null,
    nextBlockedId: s.nextBlockedId,
  };
}

/**
 * Step back one counted move and select the sheep that made it. Returns `s`
 * itself when there is nothing to undo.
 */
function applyUndo(s: Session): Session {
  if (s.history.length === 0) return s;
  return {
    ...s,
    game: s.history[s.history.length - 1],
    history: s.history.slice(0, -1),
    run: null,
    queued: null,
    selected: s.movers[s.movers.length - 1],
    queuedSheep: null,
    movers: s.movers.slice(0, -1),
    munch: null,
    blocked: null,
  };
}

/**
 * Back to the starting layout with sheep 0 selected. Returns `s` itself when
 * no move has been made (an empty history also means no run is playing).
 */
function applyRestart(s: Session): Session {
  if (s.history.length === 0) return s;
  return {
    ...s,
    game: s.start,
    history: [],
    run: null,
    queued: null,
    selected: 0,
    queuedSheep: null,
    movers: [],
    munch: null,
    blocked: null,
  };
}

/**
 * Select a sheep. Applies at once, also during a run, and touches nothing but
 * `selected`. Returns `s` itself for the selected sheep, an index that is not a
 * sheep, or a finished field.
 */
function applySelect(s: Session, sheep: number): Session {
  if (sheep === s.selected) return s;
  if (!Number.isInteger(sheep) || sheep < 0 || sheep >= s.game.sheep.length) return s;
  if (isOver(s)) return s;
  return { ...s, selected: sheep };
}

export function sessionReducer(s: Session, a: SessionAction): Session {
  switch (a.type) {
    case 'swipe':
      // During a run the swipe is buffered even if the run ends the field;
      // runEnd then drops it.
      if (s.run) return { ...s, queued: a.dir, queuedSheep: a.sheep };
      if (isOver(s)) return s;
      return applySwipe(s, a.sheep, a.dir);
    case 'runEnd': {
      if (!s.run || a.runId !== s.run.id) return s;
      const { id, sheep, bites } = s.run;
      const munch = bites.length > 0 && !isOver(s) ? { id, sheep, bites: bites.length } : null;
      const idle: Session = { ...s, run: null, queued: null, queuedSheep: null, munch };
      if (isOver(s)) return idle;
      if (s.queued !== null && s.queuedSheep !== null) {
        // A move clears the munch; a swipe that turns out to be blocked keeps it.
        return applySwipe(idle, s.queuedSheep, s.queued);
      }
      return idle;
    }
    case 'undo':
      return applyUndo(s);
    case 'restart':
      return applyRestart(s);
    case 'select':
      return applySelect(s, a.sheep);
    default:
      return s;
  }
}

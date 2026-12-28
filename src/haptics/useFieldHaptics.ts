import { useEffect, useRef } from 'react';

import { isCleared } from '../game';
import type { State } from '../game';
import type { Plans } from '../play/haptics';
import type { Session } from '../play/session';
import type { Haptics } from './player';

interface At {
  /** The field is cleared and its last run is over: the celebration starts. */
  clearDone: boolean;
  /** Whether Reduce Motion was on at launch. */
  reduced: boolean;
  /** False while the field list covers the field: it is then silent. */
  active: boolean;
}

/** What the last effect saw. */
interface Seen {
  /** The newest run so far. Ids only grow. */
  runId: number;
  /** Whether that run was still playing. */
  running: boolean;
  blockedId: number;
  game: State;
  /** The last cleared state whose clear was played or passed by in silence. */
  cleared: State | null;
  active: boolean;
}

/**
 * Starts and stops one field's haptics, or its sounds: `plans` says what each event
 * plays, and must be the same object on every render. One effect compares each committed session
 * with the last one it saw, so nothing plays twice when the screen renders again or
 * the reducer runs again. What a field already shows when it mounts plays nothing.
 *
 * Undo and Restart are seen here, not in their buttons: a run's plan is made in an
 * effect, which React may only run after the next press, so a `stop()` in the button
 * could come too early.
 */
export function useFieldHaptics<K>(
  haptics: Haptics<K>,
  plans: Plans<K>,
  session: Session,
  { clearDone, reduced, active }: At,
): void {
  const lastSeen = useRef<Seen | null>(null);

  useEffect(() => {
    const { game, run, blocked } = session;
    const seen = lastSeen.current;
    lastSeen.current = {
      runId: run?.id ?? seen?.runId ?? 0,
      running: run !== null,
      blockedId: blocked?.id ?? seen?.blockedId ?? 0,
      game,
      cleared: clearDone ? game : (seen?.cleared ?? null),
      active,
    };
    if (seen === null) return;
    if (!active) {
      // Once, not each time: the field may play on under the list, whose switch has a tap of its own.
      if (seen.active) haptics.stop();
      return;
    }

    if (run !== null && run.id > seen.runId) {
      haptics.play(plans.run(run, game.failed ? 'failed' : isCleared(game) ? 'cleared' : 'open', reduced));
    } else if (game !== seen.game) {
      // Undo or restart.
      haptics.stop();
    } else if (seen.running && run === null) {
      // A resize ends a run early: its other bites are never eaten on screen.
      haptics.dropBites();
    }
    if (blocked !== null && blocked.id > seen.blockedId) haptics.play(plans.blocked);
    if (clearDone && game !== seen.cleared) haptics.play(plans.clear(reduced));
  }, [haptics, plans, session, clearDone, reduced, active]);

  // Another field opened.
  useEffect(() => () => haptics.stop(), [haptics]);
}

/**
 * The save store: loads saved progress once and writes it after each clear.
 *
 * The file IO is injected (`ProgressIO`), so this module imports no Expo and
 * Jest runs it against an in-memory IO. `progressFile.ts` supplies the real IO.
 * The IO is plain named-file operations; the safe-write sequence lives here.
 *
 * Rules (AC15, issue #10):
 * - `load()` reads once; later calls return the same result. A read that
 *   throws is retried; if every attempt throws, the session is read-only
 *   (defaults, not corrupt) and nothing is written over the save.
 * - If `progress.json` is missing, a complete `progress.json.tmp` (a save
 *   killed between its two steps) is loaded instead. A missing or cut-short
 *   temp file gives defaults, not corrupt.
 * - `save()` never writes over a file from a newer app version (`readOnly`).
 * - Before the first write over a corrupt `progress.json`, the bad file is backed up.
 * - A save writes `progress.json.tmp`, then moves it over `progress.json`, so a
 *   kill mid-write never leaves a cut-short `progress.json`. A leftover temp
 *   file next to `progress.json` is ignored and overwritten by the next save.
 * - A write that throws returns false instead of crashing. Progress stays in
 *   memory and the next clear writes it again.
 */
import { defaultProgress, parseProgress, serializeProgress } from '../play/progress';
import type { LoadResult, Progress } from '../play/progress';

export const SAVE_NAME = 'progress.json';
export const TEMP_NAME = 'progress.json.tmp';
export const BACKUP_NAME = 'progress.corrupt.json';

/** Attempts per file at load, including the first. */
const READ_ATTEMPTS = 3;

export interface ProgressIO {
  /** The file's text, or null when it does not exist. May throw. */
  read(name: string): string | null;
  /** Creates or replaces the file with `text`. May throw. */
  write(name: string, text: string): void;
  /** Moves `from` to `to`, replacing `to` if it exists. May throw. */
  replace(from: string, to: string): void;
  /** Copies `from` to `to`, replacing `to` if it exists. May throw. */
  copy(from: string, to: string): void;
}

export interface ProgressStore {
  load(): LoadResult;
  /** Writes `p`. Returns false when nothing was written (read-only save or a failed write). */
  save(p: Progress): boolean;
}

const UNREADABLE = Symbol('unreadable');

export function createProgressStore(io: ProgressIO): ProgressStore {
  let loaded: LoadResult | null = null;
  // Set once the backup has been tried, so a later save never copies our own
  // good file over the backup of the corrupt one.
  let backupDone = false;

  function readWithRetry(name: string): string | null | typeof UNREADABLE {
    for (let attempt = 0; attempt < READ_ATTEMPTS; attempt++) {
      try {
        return io.read(name);
      } catch {
        // Try again.
      }
    }
    return UNREADABLE;
  }

  function readSave(): LoadResult {
    // Unreadable is not corrupt: play in memory and never write over the file.
    const unreadable: LoadResult = { progress: defaultProgress(), corrupt: false, readOnly: true };
    const main = readWithRetry(SAVE_NAME);
    if (main === UNREADABLE) return unreadable;
    if (main !== null) return parseProgress(main);

    const temp = readWithRetry(TEMP_NAME);
    if (temp === UNREADABLE) return unreadable;
    const fromTemp = parseProgress(temp);
    // A cut-short temp file is a first save that never finished: nothing to back up.
    return fromTemp.corrupt ? { progress: defaultProgress(), corrupt: false, readOnly: false } : fromTemp;
  }

  function load(): LoadResult {
    if (!loaded) loaded = readSave();
    return loaded;
  }

  function save(p: Progress): boolean {
    const { corrupt, readOnly } = load();
    if (readOnly) return false;
    if (corrupt && !backupDone) {
      backupDone = true;
      try {
        io.copy(SAVE_NAME, BACKUP_NAME);
      } catch {
        // Losing the backup must not also lose this clear.
      }
    }
    try {
      io.write(TEMP_NAME, serializeProgress(p));
      io.replace(TEMP_NAME, SAVE_NAME);
      return true;
    } catch {
      return false;
    }
  }

  return { load, save };
}

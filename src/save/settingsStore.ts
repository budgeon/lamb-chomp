/**
 * The settings store: whether haptics are on, in a file of its own next to the save.
 *
 * As in `progressStore.ts`, the file IO is injected, so this module imports no Expo.
 * It never names a progress file: a fault here cannot cost a player their save.
 *
 * Rules (AC16):
 * - Haptics are on unless the file says `true` or `false`. A missing, corrupt or
 *   unreadable file never stops the app, and loading never writes.
 * - Saving keeps what else the file holds: a newer version may have added settings.
 *   If the file could not be read, a save reads it again first, and writes nothing
 *   if that fails too.
 * - A save writes `settings.json.tmp`, then moves it over `settings.json`, so a kill
 *   mid-write never leaves a cut-short file. A leftover temp file is ignored.
 */
import type { ProgressIO } from './progressStore';

export const SETTINGS_NAME = 'settings.json';
export const SETTINGS_TEMP = 'settings.json.tmp';

export type SettingsIO = Pick<ProgressIO, 'read' | 'write' | 'replace'>;

export interface SettingsStore {
  /** Whether haptics are on. Reads the file once; later calls return this session's choice. */
  loadHaptics(): boolean;
  /** Keeps the choice for this session and writes it. Returns false when it could not be written. */
  saveHaptics(on: boolean): boolean;
}

type Contents = Readonly<Record<string, unknown>>;

/** What the file holds, or nothing when it is missing or corrupt. */
function parse(text: string | null): Contents {
  try {
    const value: unknown = JSON.parse(text ?? '');
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Contents) : {};
  } catch {
    return {};
  }
}

export function createSettingsStore(io: SettingsIO): SettingsStore {
  // Null until the file has been read. A read that throws leaves it null.
  let contents: Contents | null = null;
  let choice: boolean | null = null;

  /** May throw. */
  function read(): Contents {
    contents ??= parse(io.read(SETTINGS_NAME));
    return contents;
  }

  function loadHaptics(): boolean {
    if (choice === null) {
      try {
        const { haptics } = read();
        choice = typeof haptics === 'boolean' ? haptics : true;
      } catch {
        choice = true;
      }
    }
    return choice;
  }

  function saveHaptics(on: boolean): boolean {
    choice = on;
    try {
      const next = { version: 1, ...read(), haptics: on };
      io.write(SETTINGS_TEMP, JSON.stringify(next));
      io.replace(SETTINGS_TEMP, SETTINGS_NAME);
      contents = next;
      return true;
    } catch {
      return false;
    }
  }

  return { loadHaptics, saveHaptics };
}

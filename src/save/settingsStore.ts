/**
 * The settings store: whether sound and haptics are on, in a file of its own next to the save.
 *
 * As in `progressStore.ts`, the file IO is injected, so this module imports no Expo.
 * It never names a progress file: a fault here cannot cost a player their save.
 *
 * Rules:
 * - Each setting is on unless the file says `true` or `false`. A missing, corrupt or
 *   unreadable file never stops the app, and loading never writes.
 * - Saving writes what the file holds, then every setting the player changed this
 *   session. So a newer version's settings are kept, and a choice whose write failed
 *   is written by the next save of either setting. If the file could not be read, a
 *   save reads it again first, and writes nothing if that fails too.
 * - A save writes `settings.json.tmp`, then moves it over `settings.json`, so a kill
 *   mid-write never leaves a cut-short file.
 * - On iOS that move removes `settings.json` first, so a kill in between leaves only
 *   the temp file (#69). When `settings.json` is missing, a whole temp file is used,
 *   and moved to `settings.json` before the next save writes over it. When
 *   `settings.json` exists, even corrupt, the temp file is ignored.
 */
import type { ProgressIO } from './progressStore';

export const SETTINGS_NAME = 'settings.json';
export const SETTINGS_TEMP = 'settings.json.tmp';

export type SettingsIO = Pick<ProgressIO, 'read' | 'write' | 'replace'>;

export interface SettingsStore {
  /** Whether haptics are on. Later calls return this session's choice. */
  loadHaptics(): boolean;
  /** Keeps the choice for this session and writes it. Returns false when it could not be written. */
  saveHaptics(on: boolean): boolean;
  /** Whether sound is on, as `loadHaptics`. */
  loadSound(): boolean;
  /** As `saveHaptics`. */
  saveSound(on: boolean): boolean;
}

type Setting = 'haptics' | 'sound';
type Contents = Readonly<Record<string, unknown>>;

/** What the file holds, or null when it is missing or not a whole settings file. */
function parse(text: string | null): Contents | null {
  try {
    const value: unknown = JSON.parse(text ?? '');
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Contents) : null;
  } catch {
    return null;
  }
}

export function createSettingsStore(io: SettingsIO): SettingsStore {
  // Null until the file has been read, and again after a failed save. A read that throws leaves it null.
  let contents: Contents | null = null;
  // The temp file is the only good copy: `settings.json` is missing.
  let promoteTemp = false;
  /** What each setting is this session. */
  const choices: Partial<Record<Setting, boolean>> = {};
  /** The settings the player changed this session. */
  const changed: Partial<Record<Setting, boolean>> = {};

  /** May throw. */
  function read(): Contents {
    if (contents === null) {
      const main = io.read(SETTINGS_NAME);
      const temp = main === null ? parse(io.read(SETTINGS_TEMP)) : null;
      promoteTemp = temp !== null;
      contents = temp ?? parse(main) ?? {};
    }
    return contents;
  }

  function load(setting: Setting): boolean {
    let choice = choices[setting];
    if (choice === undefined) {
      try {
        const value = read()[setting];
        choice = typeof value === 'boolean' ? value : true;
      } catch {
        choice = true;
      }
      choices[setting] = choice;
    }
    return choice;
  }

  function save(setting: Setting, on: boolean): boolean {
    choices[setting] = on;
    changed[setting] = on;
    try {
      const next = { version: 1, ...read(), ...changed };
      if (promoteTemp) {
        io.replace(SETTINGS_TEMP, SETTINGS_NAME);
        promoteTemp = false;
      }
      io.write(SETTINGS_TEMP, JSON.stringify(next));
      io.replace(SETTINGS_TEMP, SETTINGS_NAME);
      contents = next;
      return true;
    } catch {
      // A failed move may have left only the temp file, so the next save looks again.
      contents = null;
      return false;
    }
  }

  return {
    loadHaptics: () => load('haptics'),
    saveHaptics: (on) => save('haptics', on),
    loadSound: () => load('sound'),
    saveSound: (on) => save('sound', on),
  };
}

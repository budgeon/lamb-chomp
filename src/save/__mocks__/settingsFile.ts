/**
 * Jest stand-in for `../settingsFile` (enable with `jest.mock` of that module next to
 * the test): the real store over a file in memory, so `expo-file-system` never loads.
 *
 * Reach the probe through the mocked module, not by importing this file directly
 * (a direct import is a separate module instance):
 *   const { settingsProbe } = jest.requireMock<typeof import('../../save/__mocks__/settingsFile')>('../../save/settingsFile');
 */
import { SETTINGS_NAME, createSettingsStore } from '../settingsStore';
import type { SettingsIO, SettingsStore } from '../settingsStore';

const files = new Map<string, string>();

const io: SettingsIO = {
  read: (name) => files.get(name) ?? null,
  write: (name, text) => {
    files.set(name, text);
  },
  replace: (from, to) => {
    const text = files.get(from);
    if (text === undefined) throw new Error(`ENOENT ${from}`);
    files.delete(from);
    files.set(to, text);
    if (to === SETTINGS_NAME) settingsProbe.writes.push(text);
  },
};

let store = createSettingsStore(io);

export const settingsProbe = {
  /** Every text `settings.json` was given, in order. */
  writes: [] as string[],
  /** The text of `settings.json`, or null when there is none. */
  text: (): string | null => io.read(SETTINGS_NAME),
  /** As if the app were started again with this file, or with no file. */
  restart(text: string | null = null): void {
    files.clear();
    if (text !== null) files.set(SETTINGS_NAME, text);
    settingsProbe.writes = [];
    store = createSettingsStore(io);
  },
};

export const settingsStore: SettingsStore = {
  loadHaptics: () => store.loadHaptics(),
  saveHaptics: (on) => store.saveHaptics(on),
  loadSound: () => store.loadSound(),
  saveSound: (on) => store.saveSound(on),
};

/**
 * The real settings file, in the Documents directory beside the save. It uses the
 * save's file operations, so `progressFile.ts` stays the only module that imports
 * `expo-file-system`. Not unit-tested: Jest mocks this module; Maestro covers it.
 */
import { fileProgressIO } from './progressFile';
import { createSettingsStore } from './settingsStore';
import type { SettingsStore } from './settingsStore';

export const settingsStore: SettingsStore = createSettingsStore(fileProgressIO);

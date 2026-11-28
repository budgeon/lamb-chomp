/**
 * The real save files in the app's Documents directory, which survives app
 * updates and is included in device backups. The file names and the safe-write
 * sequence (temp file, then move) live in `progressStore.ts`; this is a thin
 * adapter with one call per operation.
 *
 * This is the only module that imports `expo-file-system` (the purity test
 * checks this). The calls are the synchronous SDK 58 `File` API, so the save is
 * read at startup before the first render and written synchronously at a
 * clear. Each operation builds fresh `File` objects, because a move changes the
 * moved object's path. Not unit-tested: Jest mocks this module; Maestro covers
 * it on device.
 */
import { File, Paths } from 'expo-file-system';

import { createProgressStore } from './progressStore';
import type { ProgressIO, ProgressStore } from './progressStore';

const fileNamed = (name: string) => new File(Paths.document, name);

export const fileProgressIO: ProgressIO = {
  read(name) {
    const file = fileNamed(name);
    return file.exists ? file.textSync() : null;
  },
  write(name, text) {
    fileNamed(name).writeSync(text);
  },
  replace(from, to) {
    // On iOS (58.0.14) this removes `to`, then moves `from`. The store loads the
    // temp file when `progress.json` is missing, which covers a kill in between.
    fileNamed(from).moveSync(fileNamed(to), { overwrite: true });
  },
  copy(from, to) {
    // copy() returns a Promise in 58.0.14; copySync is the synchronous form.
    fileNamed(from).copySync(fileNamed(to), { overwrite: true });
  },
};

export const progressStore: ProgressStore = createProgressStore(fileProgressIO);

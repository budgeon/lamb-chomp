/// <reference types="jest" />
/**
 * Issue #10: two ways saved progress can be lost.
 *
 * 1. A read that throws at launch (a transient error) is treated as a corrupt
 *    save, so the next clear writes defaults-plus-one-clear over a good file.
 * 2. Writes are not atomic, so a kill mid-write leaves a cut-short
 *    `progress.json` that the next launch treats as corrupt.
 *
 * The tests run the store over `FakeDisk`, a tiny in-memory file system that
 * can make reads throw and can "kill the app" in the middle of a mutating
 * operation. `ioFor(disk)` is the only place that knows the shape of
 * `ProgressIO`: if the fix changes that interface (for example to add a temp
 * file and a move), update `ioFor` and keep the scenarios and assertions.
 */
import * as fs from 'fs';
import * as path from 'path';

import { levelById } from '../../game/__testutils__/levels';
import { ECONOMY } from '../../economy/config';
import { parseProgress, recordClear } from '../../play/progress';
import type { Progress } from '../../play/progress';
import { TEMP_NAME, createProgressStore } from '../progressStore';
import type { ProgressIO } from '../progressStore';

const GOOD_SAVE = fs.readFileSync(
  path.join(__dirname, '../../play/__tests__/fixtures/progress-v1.json'),
  'utf8',
);
const SAVE = 'progress.json';

/** Thrown by FakeDisk when the simulated app is killed. */
class Killed extends Error {}

class FakeDisk {
  files = new Map<string, string>();
  /** Upcoming reads that throw (a transient read error). */
  readFailures = 0;
  /** Kill the app during the Nth mutating op (1-based); null never kills. */
  killAtOp: number | null = null;
  ops = 0;
  dead = false;

  read(name: string): string | null {
    if (this.dead) throw new Killed();
    if (this.readFailures > 0) {
      this.readFailures--;
      throw new Error('EIO: transient read error');
    }
    return this.files.has(name) ? this.files.get(name)! : null;
  }

  exists(name: string): boolean {
    if (this.dead) throw new Killed();
    return this.files.has(name);
  }

  /** Non-atomic, like expo-file-system 58.0.14's writeSync: a kill leaves the first half. */
  write(name: string, text: string): void {
    if (this.step()) {
      this.files.set(name, text.slice(0, Math.floor(text.length / 2)));
      this.die();
    }
    this.files.set(name, text);
  }

  copy(from: string, to: string): void {
    if (this.step()) this.die();
    const text = this.files.get(from);
    if (text === undefined) throw new Error(`ENOENT ${from}`);
    this.files.set(to, text);
  }

  move(from: string, to: string): void {
    if (this.step()) this.die();
    const text = this.files.get(from);
    if (text === undefined) throw new Error(`ENOENT ${from}`);
    this.files.delete(from);
    this.files.set(to, text);
  }

  remove(name: string): void {
    if (this.step()) this.die();
    this.files.delete(name);
  }

  /** The next launch: the process is alive again with whatever is on disk. */
  relaunch(): void {
    this.dead = false;
    this.killAtOp = null;
    this.readFailures = 0;
  }

  /** True when this mutating op is the one the app dies in. */
  private step(): boolean {
    if (this.dead) throw new Killed();
    this.ops++;
    return this.killAtOp !== null && this.ops === this.killAtOp;
  }

  private die(): never {
    this.dead = true;
    throw new Killed();
  }
}

/** Adapts FakeDisk to the store's injected IO, mirroring `progressFile.ts`. */
function ioFor(disk: FakeDisk): ProgressIO {
  return {
    read: (name) => (disk.exists(name) ? disk.read(name) : null),
    write: (name, text) => disk.write(name, text),
    // Like 58.0.14 moveSync(overwrite) on iOS: remove the destination, then move.
    replace: (from, to) => {
      if (disk.exists(to)) disk.remove(to);
      disk.move(from, to);
    },
    copy: (from, to) => disk.copy(from, to),
  };
}

/** One clear of a field not in the good save, built on `p` the way App.onClear does. */
function clearOne(p: Progress): Progress {
  const level = levelById('field-04');
  return recordClear(p, level, level.par, ECONOMY.earn).progress;
}

const GOOD = parseProgress(GOOD_SAVE).progress;

/** The good save's three fields and its 50 coins are all still there. */
function expectGoodSaveKept(p: Progress) {
  for (const id of Object.keys(GOOD.fields)) expect(p.fields[id]).toEqual(GOOD.fields[id]);
  expect(p.coins).toBeGreaterThanOrEqual(GOOD.coins);
}

describe('issue #10, part 1: a read that throws at launch', () => {
  it('a transient read error at launch does not overwrite a good save on the next clear', () => {
    const disk = new FakeDisk();
    disk.files.set(SAVE, GOOD_SAVE);
    disk.readFailures = 1;

    const store = createProgressStore(ioFor(disk));
    store.save(clearOne(store.load().progress));

    disk.relaunch();
    const next = createProgressStore(ioFor(disk)).load();
    expect(next.corrupt).toBe(false);
    expectGoodSaveKept(next.progress);
  });

  it('a read that keeps throwing for the whole session writes nothing over the save', () => {
    const disk = new FakeDisk();
    disk.files.set(SAVE, GOOD_SAVE);
    disk.readFailures = Number.POSITIVE_INFINITY;

    const store = createProgressStore(ioFor(disk));
    const first = store.load();
    const saved = [store.save(clearOne(first.progress)), store.save(clearOne(first.progress))];
    expect(disk.files.get(SAVE)).toBe(GOOD_SAVE);
    expect(saved).toEqual([false, false]);
    expect(first.corrupt).toBe(false); // a read that threw is not corrupt text
  });
});

describe('issue #10, part 2: a kill in the middle of a save', () => {
  it('at every crash point of a save, the next launch loads the old or the new progress, never defaults', () => {
    // Count the mutating ops in one save, whatever the store's write sequence is.
    const probe = new FakeDisk();
    probe.files.set(SAVE, GOOD_SAVE);
    const probeStore = createProgressStore(ioFor(probe));
    const after = clearOne(probeStore.load().progress);
    expect(probeStore.save(after)).toBe(true);
    const opsPerSave = probe.ops;
    expect(opsPerSave).toBeGreaterThan(0);

    for (let k = 1; k <= opsPerSave; k++) {
      const disk = new FakeDisk();
      disk.files.set(SAVE, GOOD_SAVE);
      disk.killAtOp = k;
      const store = createProgressStore(ioFor(disk));
      store.save(clearOne(store.load().progress));
      expect(disk.dead).toBe(true);

      disk.relaunch();
      const next = createProgressStore(ioFor(disk)).load();
      // Fails with the crash point in the message.
      expect({ crashAtOp: k, corrupt: next.corrupt }).toEqual({ crashAtOp: k, corrupt: false });
      expectGoodSaveKept(next.progress);
      expect([GOOD.coins, after.coins]).toContain(next.progress.coins);
    }
  });

  // Issue #13: the same loop from the state a first save killed after its temp
  // write leaves behind, 'temp complete, main missing'. The load reads the
  // temp file, and the next save first promotes it to progress.json, then
  // saves as usual: today 4 mutating ops (the promoting rename, the temp
  // write, the delete of progress.json and the move over it). Not asserted
  // exactly, so a change in the sequence fails on behaviour, not on a count.
  it('from a complete temp file and no progress.json, every crash point keeps the old or the new progress', () => {
    const tempOnly = () => {
      const disk = new FakeDisk();
      disk.files.set(TEMP_NAME, GOOD_SAVE);
      return disk;
    };
    const probe = tempOnly();
    const probeStore = createProgressStore(ioFor(probe));
    const loaded = probeStore.load();
    expect(loaded.corrupt).toBe(false);
    expectGoodSaveKept(loaded.progress);
    const after = clearOne(loaded.progress);
    expect(probeStore.save(after)).toBe(true);
    const opsPerSave = probe.ops;
    expect(opsPerSave).toBeGreaterThan(0);

    for (let k = 1; k <= opsPerSave; k++) {
      const disk = tempOnly();
      disk.killAtOp = k;
      const store = createProgressStore(ioFor(disk));
      store.save(clearOne(store.load().progress));
      expect(disk.dead).toBe(true);

      disk.relaunch();
      const next = createProgressStore(ioFor(disk)).load();
      expect({ crashAtOp: k, corrupt: next.corrupt }).toEqual({ crashAtOp: k, corrupt: false });
      // The good save's fields, with the crash point in the message.
      const kept = Object.fromEntries(Object.keys(GOOD.fields).map((id) => [id, next.progress.fields[id]]));
      expect({ crashAtOp: k, fields: kept }).toEqual({ crashAtOp: k, fields: GOOD.fields });
      expectGoodSaveKept(next.progress);
      expect({ crashAtOp: k, coinsOk: [GOOD.coins, after.coins].includes(next.progress.coins) }).toEqual({
        crashAtOp: k,
        coinsOk: true,
      });
    }
  });
});

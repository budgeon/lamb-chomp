/// <reference types="jest" />
/**
 * AC15: the save store over an injected in-memory IO. Covers read-once, the
 * corrupt-file backup before the first write, never writing over a newer
 * version's file, and write failures that must not crash.
 */
import * as fs from 'fs';
import * as path from 'path';

import { defaultProgress, serializeProgress } from '../../play/progress';
import type { Progress } from '../../play/progress';
import { BACKUP_NAME, SAVE_NAME, TEMP_NAME, createProgressStore } from '../progressStore';
import type { ProgressIO } from '../progressStore';

const fixture = (name: string) =>
  fs.readFileSync(path.join(__dirname, '../../play/__tests__/fixtures', name), 'utf8');

/**
 * In-memory IO over named files. `calls` records, in order, what happens to the
 * save itself: 'read' (a read of progress.json), 'backup' (a copy to the backup)
 * and 'write' (progress.json replaced). The temp-file steps of a save are not
 * in `calls`; `state.temp` holds the temp file.
 */
function memoryIO(initial: string | null, temp: string | null = null) {
  const calls: string[] = [];
  const state = { text: initial, temp, backup: null as string | null };
  const get = (name: string) =>
    name === SAVE_NAME ? state.text : name === TEMP_NAME ? state.temp : state.backup;
  const set = (name: string, text: string | null) => {
    if (name === SAVE_NAME) state.text = text;
    else if (name === TEMP_NAME) state.temp = text;
    else state.backup = text;
  };
  const io: ProgressIO = {
    read: jest.fn((name: string) => {
      if (name === SAVE_NAME) calls.push('read');
      return get(name);
    }),
    write: jest.fn((name: string, text: string) => {
      set(name, text);
    }),
    replace: jest.fn((from: string, to: string) => {
      const text = get(from);
      if (text === null) throw new Error(`ENOENT ${from}`);
      if (to === SAVE_NAME) calls.push('write');
      set(to, text);
      set(from, null);
    }),
    copy: jest.fn((from: string, to: string) => {
      if (to === BACKUP_NAME) calls.push('backup');
      const text = get(from);
      if (text === null) throw new Error(`ENOENT ${from}`);
      set(to, text);
    }),
  };
  return { io, calls, state };
}

const CLEARED: Progress = {
  ...defaultProgress(),
  coins: 25,
  fields: { 'field-01': { stars: 3, badge: true, bestMoves: 5 } },
};

describe('createProgressStore (AC15)', () => {
  it('load reads exactly once and returns the same result after', () => {
    const { io } = memoryIO(fixture('progress-v1.json'));
    const store = createProgressStore(io);
    const first = store.load();
    expect(store.load()).toBe(first);
    store.save(first.progress);
    expect(io.read).toHaveBeenCalledTimes(1);
    expect(first.progress.coins).toBe(50);
  });

  it('missing file: defaults, and the first save writes the serialized text', () => {
    const { io, state, calls } = memoryIO(null);
    const store = createProgressStore(io);
    expect(store.load()).toEqual({ progress: defaultProgress(), corrupt: false, readOnly: false });
    expect(store.save(CLEARED)).toBe(true);
    expect(state.text).toBe(serializeProgress(CLEARED));
    expect(calls).toEqual(['read', 'write']); // no backup when nothing was corrupt
  });

  it('corrupt file: the first save backs it up before writing; the second save does not back up again', () => {
    const corrupt = fixture('progress-corrupt.txt');
    const { io, calls, state } = memoryIO(corrupt);
    const store = createProgressStore(io);
    expect(store.load()).toEqual({ progress: defaultProgress(), corrupt: true, readOnly: false });

    expect(store.save(CLEARED)).toBe(true);
    expect(calls).toEqual(['read', 'backup', 'write']);
    expect(state.backup).toBe(corrupt);

    expect(store.save({ ...CLEARED, coins: 30 })).toBe(true);
    expect(calls).toEqual(['read', 'backup', 'write', 'write']);
    expect(state.backup).toBe(corrupt); // the backup still holds the corrupt text
  });

  it('a write that throws: save returns false without throwing, and the next save writes again', () => {
    const { io, state } = memoryIO(null);
    (io.write as jest.Mock).mockImplementationOnce(() => {
      throw new Error('disk full');
    });
    const store = createProgressStore(io);
    let first: boolean | undefined;
    expect(() => {
      first = store.save(CLEARED);
    }).not.toThrow();
    expect(first).toBe(false);
    expect(state.text).toBeNull();

    expect(store.save(CLEARED)).toBe(true);
    expect(io.write).toHaveBeenCalledTimes(2);
    expect(state.text).toBe(serializeProgress(CLEARED));
  });

  it('a backup that throws still writes', () => {
    const { io, calls, state } = memoryIO('not json');
    (io.copy as jest.Mock).mockImplementation(() => {
      calls.push('backup');
      throw new Error('copy failed');
    });
    const store = createProgressStore(io);
    expect(store.save(CLEARED)).toBe(true);
    expect(calls).toEqual(['read', 'backup', 'write']);
    expect(state.text).toBe(serializeProgress(CLEARED));
  });

  it('a newer version (readOnly): save never writes or backs up', () => {
    const v3 = fixture('progress-v3.json');
    const { io, state } = memoryIO(v3);
    const store = createProgressStore(io);
    expect(store.load()).toMatchObject({ corrupt: false, readOnly: true });
    expect(store.save(CLEARED)).toBe(false);
    expect(store.save(CLEARED)).toBe(false);
    expect(io.write).not.toHaveBeenCalled();
    expect(io.copy).not.toHaveBeenCalled();
    expect(state.text).toBe(v3);
  });

  // Issue #10: this replaced 'a read that throws: defaults with corrupt true'.
  // A read that throws is not corrupt data and must never lead to a write.
  it('a read that keeps throwing: retried 3 times, then read-only defaults (not corrupt) and nothing written', () => {
    const good = fixture('progress-v1.json');
    const { io, state } = memoryIO(good);
    (io.read as jest.Mock).mockImplementation(() => {
      throw new Error('permission denied');
    });
    const store = createProgressStore(io);
    expect(store.load()).toEqual({ progress: defaultProgress(), corrupt: false, readOnly: true });
    expect(io.read).toHaveBeenCalledTimes(3);
    expect(store.save(CLEARED)).toBe(false);
    expect(io.write).not.toHaveBeenCalled();
    expect(io.replace).not.toHaveBeenCalled();
    expect(io.copy).not.toHaveBeenCalled();
    expect(state.text).toBe(good);
    expect(state.backup).toBeNull();
  });

  it('a read that throws once, then succeeds: the save loads and the next save writes', () => {
    const { io, state } = memoryIO(fixture('progress-v1.json'));
    (io.read as jest.Mock).mockImplementationOnce(() => {
      throw new Error('EIO');
    });
    const store = createProgressStore(io);
    const loaded = store.load();
    expect(loaded).toMatchObject({ corrupt: false, readOnly: false });
    expect(loaded.progress.coins).toBe(50);
    expect(store.save(CLEARED)).toBe(true);
    expect(state.text).toBe(serializeProgress(CLEARED));
  });

  it('a v1 file loads migrated, and the next save writes it as v2 with the same coins and fields', () => {
    const v1 = fixture('progress-v1.json');
    const { io, state, calls } = memoryIO(v1);
    const store = createProgressStore(io);
    const loaded = store.load();
    expect(loaded).toMatchObject({ corrupt: false, readOnly: false });
    expect(store.save(loaded.progress)).toBe(true);
    expect(calls).toEqual(['read', 'write']); // a migration is not corruption: no backup
    const written = JSON.parse(state.text!);
    expect(written).toEqual({ ...JSON.parse(v1), version: 2, spent: 0, purchased: 0, owned: [], equipped: defaultProgress().equipped });
    expect(Object.keys(written)).toEqual(['version', 'coins', 'spent', 'purchased', 'owned', 'equipped', 'fields']);
  });

  it('save before load loads first, so the readOnly guard still applies', () => {
    const { io } = memoryIO(fixture('progress-v3.json'));
    const store = createProgressStore(io);
    expect(store.save(CLEARED)).toBe(false);
    expect(io.read).toHaveBeenCalledTimes(1);
    expect(io.write).not.toHaveBeenCalled();
  });
});

describe('createProgressStore: the temp file (issue #10)', () => {
  const half = (text: string) => text.slice(0, Math.floor(text.length / 2));

  it('a save writes the temp file, then moves it over progress.json', () => {
    const { io, state } = memoryIO(fixture('progress-v1.json'));
    const store = createProgressStore(io);
    expect(store.save(CLEARED)).toBe(true);
    expect(io.write).toHaveBeenCalledWith(TEMP_NAME, serializeProgress(CLEARED));
    expect(io.replace).toHaveBeenCalledWith(TEMP_NAME, SAVE_NAME);
    expect(state.text).toBe(serializeProgress(CLEARED));
  });

  it('a move that throws: save returns false and progress.json is unchanged', () => {
    const good = fixture('progress-v1.json');
    const { io, state } = memoryIO(good);
    (io.replace as jest.Mock).mockImplementationOnce(() => {
      throw new Error('move failed');
    });
    const store = createProgressStore(io);
    expect(store.save(CLEARED)).toBe(false);
    expect(state.text).toBe(good);
  });

  it('progress.json missing and a complete temp file: loads the temp file', () => {
    const { io } = memoryIO(null, serializeProgress(CLEARED));
    expect(createProgressStore(io).load()).toEqual({ progress: CLEARED, corrupt: false, readOnly: false });
  });

  it('loaded from the temp file, a save whose temp write is cut short: the next launch still loads the temp progress', () => {
    const { io, state } = memoryIO(null, serializeProgress(CLEARED));
    (io.write as jest.Mock).mockImplementationOnce((name: string, text: string) => {
      if (name === TEMP_NAME) state.temp = half(text); // a non-atomic write killed halfway
      throw new Error('killed');
    });
    expect(createProgressStore(io).save({ ...CLEARED, coins: 30 })).toBe(false);

    const next = createProgressStore(io).load();
    expect(next).toEqual({ progress: CLEARED, corrupt: false, readOnly: false });
  });

  it('loaded from the temp file, a promoting move that throws: save returns false and the temp file is untouched', () => {
    const temp = serializeProgress(CLEARED);
    const { io, state } = memoryIO(null, temp);
    (io.replace as jest.Mock).mockImplementationOnce(() => {
      throw new Error('move failed');
    });
    const store = createProgressStore(io);
    expect(store.save({ ...CLEARED, coins: 30 })).toBe(false);
    expect(io.write).not.toHaveBeenCalled();
    expect(state.temp).toBe(temp);
    expect(state.text).toBeNull();
  });

  it('progress.json missing and a cut-short temp file: defaults, not corrupt, no backup', () => {
    const { io, calls } = memoryIO(null, half(serializeProgress(CLEARED)));
    const store = createProgressStore(io);
    expect(store.load()).toEqual({ progress: defaultProgress(), corrupt: false, readOnly: false });
    expect(store.save(CLEARED)).toBe(true);
    expect(calls).not.toContain('backup');
  });

  it('progress.json present and a leftover cut-short temp file: loads progress.json; the next save replaces it', () => {
    const good = fixture('progress-v1.json');
    const { io, state } = memoryIO(good, half(serializeProgress(CLEARED)));
    const store = createProgressStore(io);
    const loaded = store.load();
    expect(loaded).toMatchObject({ corrupt: false, readOnly: false });
    expect(loaded.progress.coins).toBe(50);
    expect(store.save(CLEARED)).toBe(true);
    expect(state.text).toBe(serializeProgress(CLEARED));
  });
});

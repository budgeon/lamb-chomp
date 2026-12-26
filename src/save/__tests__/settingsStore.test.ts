/// <reference types="jest" />
/**
 * AC16: every row of the settings table, over files in memory, and that nothing the
 * settings do ever reaches a progress file. The real files are Maestro's
 * (`haptics-setting.yaml`).
 */
import { BACKUP_NAME, SAVE_NAME, TEMP_NAME } from '../progressStore';
import { SETTINGS_NAME, SETTINGS_TEMP, createSettingsStore } from '../settingsStore';
import type { SettingsIO } from '../settingsStore';

const PROGRESS = {
  [SAVE_NAME]: '{"version":2,"coins":300}\n',
  [TEMP_NAME]: '{"version":2,"coi',
  [BACKUP_NAME]: 'not json \u0000',
};

/** Files in memory, the three progress files among them. `named` has every file name an operation was given. */
function memoryIO(settings: string | null, temp: string | null = null) {
  const files = new Map<string, string>(Object.entries(PROGRESS));
  if (settings !== null) files.set(SETTINGS_NAME, settings);
  if (temp !== null) files.set(SETTINGS_TEMP, temp);
  const named = new Set<string>();
  const io = {
    read: jest.fn((name: string) => {
      named.add(name);
      return files.get(name) ?? null;
    }),
    write: jest.fn((name: string, text: string) => {
      named.add(name);
      files.set(name, text);
    }),
    replace: jest.fn((from: string, to: string) => {
      named.add(from).add(to);
      const text = files.get(from);
      if (text === undefined) throw new Error(`ENOENT ${from}`);
      files.delete(from);
      files.set(to, text);
    }),
  } satisfies SettingsIO;
  return { io, files, named, text: () => files.get(SETTINGS_NAME) ?? null };
}
type Memory = ReturnType<typeof memoryIO>;

let memories: Memory[] = [];
const start = (settings: string | null, temp: string | null = null) => {
  const memory = memoryIO(settings, temp);
  memories.push(memory);
  return { ...memory, store: createSettingsStore(memory.io) };
};
/** What the app reads the next time it starts. */
const nextLaunch = ({ io }: Pick<Memory, 'io'>) => createSettingsStore(io).loadHaptics();

const fail = (): never => {
  throw new Error('disk trouble');
};

beforeEach(() => {
  memories = [];
});
// After every test, whatever it did.
afterEach(() => {
  expect(memories.length).toBeGreaterThan(0);
  for (const { files, named } of memories) {
    expect([...named].filter((name) => name in PROGRESS)).toEqual([]);
    for (const [name, text] of Object.entries(PROGRESS)) expect([name, files.get(name)]).toEqual([name, text]);
  }
});

describe('loading (AC16)', () => {
  it.each([
    ['missing', null, true],
    ['empty', '', true],
    ['corrupt', '{"version":1,"hap', true],
    ['null', 'null', true],
    ['a list', '[false]', true],
    ['a bare value', 'false', true],
    ['without haptics', '{"version":1}', true],
    ['haptics a word', '{"version":1,"haptics":"no"}', true],
    ['haptics a number', '{"version":1,"haptics":0}', true],
    ['haptics null', '{"version":1,"haptics":null}', true],
    ['on', '{"version":1,"haptics":true}', true],
    ['off', '{"version":1,"haptics":false}', false],
    ['off, from a newer version', '{"version":7,"haptics":false,"sound":true}', false],
  ])('%s: read once, nothing written', (_name, text, on) => {
    const { store, io, text: after } = start(text);
    expect(store.loadHaptics()).toBe(on);
    expect(store.loadHaptics()).toBe(on);
    expect(io.read).toHaveBeenCalledTimes(1);
    expect(io.write).not.toHaveBeenCalled();
    expect(io.replace).not.toHaveBeenCalled();
    expect(after()).toBe(text);
  });

  it('a leftover temp file is ignored, with and without a settings file', () => {
    const off = '{"version":1,"haptics":false}';
    expect(start(null, off).store.loadHaptics()).toBe(true);
    expect(start('{"version":1,"haptics":true}', off).store.loadHaptics()).toBe(true);
  });

  it('a read that throws: on for the whole session, no crash, nothing written', () => {
    const { store, io } = start('{"version":1,"haptics":false}');
    io.read.mockImplementationOnce(fail);
    expect(store.loadHaptics()).toBe(true);
    expect(store.loadHaptics()).toBe(true);
    expect(io.write).not.toHaveBeenCalled();
  });
});

describe('saving (AC16)', () => {
  it.each([null, '', '{"version":1,"hap', '[1]', '{"version":1,"haptics":"no"}'])('over %j: a whole file, read back at the next launch', (before) => {
    const memory = start(before);
    memory.store.loadHaptics();
    expect(memory.store.saveHaptics(false)).toBe(true);
    expect(memory.text()).toBe('{"version":1,"haptics":false}');
    expect(memory.store.loadHaptics()).toBe(false);
    expect(nextLaunch(memory)).toBe(false);
    expect(memory.store.saveHaptics(true)).toBe(true);
    expect(memory.text()).toBe('{"version":1,"haptics":true}');
    expect(memory.files.has(SETTINGS_TEMP)).toBe(false);
  });

  it('keeps unknown keys and a newer version, also when nothing was loaded first', () => {
    for (const load of [true, false]) {
      const memory = start('{"version":7,"haptics":true,"sound":{"volume":3}}');
      if (load) memory.store.loadHaptics();
      expect(memory.store.saveHaptics(false)).toBe(true);
      expect(memory.store.saveHaptics(true)).toBe(true);
      expect(memory.store.saveHaptics(false)).toBe(true);
      expect(JSON.parse(memory.text()!)).toEqual({ version: 7, haptics: false, sound: { volume: 3 } });
    }
  });

  it('killed between the write and the move: the old file is whole', () => {
    const before = '{"version":1,"haptics":true}';
    const memory = start(before);
    // Killed mid-write: half the text is there, and nothing runs after it.
    memory.io.write.mockImplementationOnce((name, text) => {
      memory.files.set(name, text.slice(0, 9));
      fail();
    });
    memory.store.saveHaptics(false);
    expect(memory.text()).toBe(before);
    expect(nextLaunch(memory)).toBe(true);
    // Killed after a whole write, before the move.
    memory.io.replace.mockImplementationOnce(fail);
    memory.store.saveHaptics(false);
    expect(memory.text()).toBe(before);
    expect(memory.files.get(SETTINGS_TEMP)).toBe('{"version":1,"haptics":false}');
    expect(nextLaunch(memory)).toBe(true);
  });

  it.each(['write', 'replace'] as const)('a %s that throws: false, the choice holds for the session, and the next use writes', (step) => {
    const memory = start('{"version":1,"haptics":true,"sound":1}');
    expect(memory.store.loadHaptics()).toBe(true);
    memory.io[step].mockImplementationOnce(fail);
    expect(memory.store.saveHaptics(false)).toBe(false);
    expect(memory.store.loadHaptics()).toBe(false);
    expect(memory.store.saveHaptics(false)).toBe(true);
    expect(JSON.parse(memory.text()!)).toEqual({ version: 1, haptics: false, sound: 1 });
  });

  it('a file that could not be read is read again before it is written over', () => {
    const before = '{"version":2,"haptics":true,"sound":1}';
    const memory = start(before);
    memory.io.read.mockImplementationOnce(fail).mockImplementationOnce(fail);
    expect(memory.store.loadHaptics()).toBe(true);
    // Still unreadable: written over, it would lose what it holds.
    expect(memory.store.saveHaptics(false)).toBe(false);
    expect(memory.io.write).not.toHaveBeenCalled();
    expect(memory.text()).toBe(before);
    expect(memory.store.loadHaptics()).toBe(false);
    expect(memory.store.saveHaptics(false)).toBe(true);
    expect(JSON.parse(memory.text()!)).toEqual({ version: 2, haptics: false, sound: 1 });
  });
});

it('uses these two files and no other', () => {
  const memory = start(null);
  memory.store.loadHaptics();
  memory.store.saveHaptics(false);
  expect([...memory.named].sort()).toEqual(['settings.json', 'settings.json.tmp']);
});

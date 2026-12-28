/// <reference types="jest" />
/**
 * AC16: every row of the settings table, over files in memory, and that nothing the
 * settings do ever reaches a progress file. The real files are Maestro's
 * (`haptics-setting.yaml`).
 */
import { BACKUP_NAME, SAVE_NAME, TEMP_NAME } from '../progressStore';
import { SETTINGS_NAME, SETTINGS_TEMP, createSettingsStore } from '../settingsStore';
import type { SettingsIO, SettingsStore } from '../settingsStore';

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
const choicesOf = (store: SettingsStore) => ({ haptics: store.loadHaptics(), sound: store.loadSound() });
/** Both choices as the app reads them the next time it starts. */
const nextChoices = ({ io }: Pick<Memory, 'io'>) => choicesOf(createSettingsStore(io));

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
    // With no settings file, the temp file is looked for too.
    expect(io.read).toHaveBeenCalledTimes(text === null ? 2 : 1);
    expect(io.write).not.toHaveBeenCalled();
    expect(io.replace).not.toHaveBeenCalled();
    expect(after()).toBe(text);
  });

  it('a leftover temp file is used without a settings file, and ignored with one', () => {
    const off = '{"version":1,"haptics":false}';
    expect(start(null, off).store.loadHaptics()).toBe(false);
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

describe('sound beside haptics (sound spec AC11, AC12)', () => {
  it.each([
    ['no file', null, { haptics: true, sound: true }],
    ['the haptics version, off', '{"version":1,"haptics":false}', { haptics: false, sound: true }],
    ['the haptics version, on', '{"version":1,"haptics":true}', { haptics: true, sound: true }],
    ['sound off', '{"version":1,"haptics":true,"sound":false}', { haptics: true, sound: false }],
    ['sound alone', '{"version":1,"sound":false}', { haptics: true, sound: false }],
    ['both off', '{"version":1,"haptics":false,"sound":false}', { haptics: false, sound: false }],
    ['sound a word', '{"version":1,"haptics":false,"sound":"no"}', { haptics: false, sound: true }],
    ['sound a number', '{"version":1,"haptics":false,"sound":0}', { haptics: false, sound: true }],
    ['sound null', '{"version":1,"haptics":false,"sound":null}', { haptics: false, sound: true }],
    ['corrupt', '{"version":1,"sound":fal', { haptics: true, sound: true }],
  ])('%s: loads, and writes nothing', (_name, text, choices) => {
    const { store, io, text: after } = start(text);
    expect(choicesOf(store)).toEqual(choices);
    expect(io.write).not.toHaveBeenCalled();
    expect(io.replace).not.toHaveBeenCalled();
    expect(after()).toBe(text);
  });

  it('saving either keeps the other and unknown keys, in both orders, loaded first or not', () => {
    const before = '{"version":7,"haptics":true,"sound":true,"music":{"volume":3}}';
    for (const load of [true, false]) {
      for (const order of [['saveHaptics', 'saveSound'], ['saveSound', 'saveHaptics']] as const) {
        const memory = start(before);
        if (load) choicesOf(memory.store);
        for (const save of order) {
          const held = JSON.parse(memory.text()!);
          expect(memory.store[save](false)).toBe(true);
          const setting = save === 'saveSound' ? 'sound' : 'haptics';
          expect(JSON.parse(memory.text()!)).toEqual({ ...held, [setting]: false });
        }
        expect(nextChoices(memory)).toEqual({ haptics: false, sound: false });
      }
    }
  });

  it('saving haptics keeps a sound choice from an earlier session, and adds none', () => {
    const held = start('{"version":1,"haptics":true,"sound":false}');
    held.store.saveHaptics(false);
    expect(nextChoices(held)).toEqual({ haptics: false, sound: false });
    const none = start('{"version":1,"haptics":true}');
    choicesOf(none.store);
    none.store.saveHaptics(false);
    expect(none.text()).toBe('{"version":1,"haptics":false}');
  });

  it.each(['read', 'write', 'replace'] as const)('a %s that fails: both choices hold, and the next save of the other writes both', (step) => {
    for (const [first, second] of [['saveHaptics', 'saveSound'], ['saveSound', 'saveHaptics']] as const) {
      const memory = start('{"version":1,"music":1}');
      memory.io[step].mockImplementationOnce(fail);
      expect(memory.store[first](false)).toBe(false);
      const setting = first === 'saveSound' ? 'sound' : 'haptics';
      expect(choicesOf(memory.store)).toEqual({ haptics: true, sound: true, [setting]: false });
      expect(memory.store[second](false)).toBe(true);
      expect(choicesOf(memory.store)).toEqual({ haptics: false, sound: false });
      expect(JSON.parse(memory.text()!)).toEqual({ version: 1, music: 1, haptics: false, sound: false });
    }
  });
});

describe('only the temp file is left (#69, sound spec AC13)', () => {
  const off = '{"version":1,"haptics":false,"sound":false}';
  const bothOn = { haptics: true, sound: true };
  const bothOff = { haptics: false, sound: false };

  it('a whole temp file is used, and loading leaves the files alone', () => {
    const memory = start(null, off);
    expect(choicesOf(memory.store)).toEqual(bothOff);
    expect(memory.io.write).not.toHaveBeenCalled();
    expect(memory.io.replace).not.toHaveBeenCalled();
    expect([memory.text(), memory.files.get(SETTINGS_TEMP)]).toEqual([null, off]);
  });

  it.each(['{"version":1,"haptics":true}', '{"version":1}', '', '{"version":1,"hap'])('beside the settings file %j it is ignored', (main) => {
    expect(choicesOf(start(main, off).store)).toEqual(bothOn);
  });

  it.each(['', '{"version":1,"haptics":false,"sou', 'null', 'false', '[false]'])('not whole, %j: both on, and a save works', (temp) => {
    const memory = start(null, temp);
    expect(choicesOf(memory.store)).toEqual(bothOn);
    expect(memory.store.saveSound(false)).toBe(true);
    expect(memory.text()).toBe('{"version":1,"sound":false}');
  });

  it('killed during the save after a recovery: the recovered choices are still there', () => {
    const memory = start(null, off);
    choicesOf(memory.store);
    memory.io.write.mockImplementationOnce((name, text) => {
      memory.files.set(name, text.slice(0, 9));
      fail();
    });
    expect(memory.store.saveSound(true)).toBe(false);
    expect(nextChoices(memory)).toEqual(bothOff);
  });

  it('a move that removes the settings file and then fails: nothing is lost at the next launch or by the next save', () => {
    const memory = start('{"version":1,"haptics":true,"sound":false,"music":1}');
    memory.io.replace.mockImplementationOnce((_from, to) => {
      memory.files.delete(to);
      fail();
    });
    expect(memory.store.saveHaptics(false)).toBe(false);
    expect(memory.text()).toBeNull();
    expect(nextChoices(memory)).toEqual(bothOff);
    // The next save is killed mid-write: the temp file was the only copy.
    memory.io.write.mockImplementationOnce((name, text) => {
      memory.files.set(name, text.slice(0, 9));
      fail();
    });
    expect(memory.store.saveSound(true)).toBe(false);
    expect(nextChoices(memory)).toEqual(bothOff);
    expect(memory.store.saveSound(true)).toBe(true);
    expect(JSON.parse(memory.text()!)).toEqual({ version: 1, haptics: false, sound: true, music: 1 });
  });
});

it('uses these two files and no other', () => {
  const memory = start(null);
  memory.store.loadHaptics();
  memory.store.saveHaptics(false);
  memory.store.loadSound();
  memory.store.saveSound(false);
  expect([...memory.named].sort()).toEqual(['settings.json', 'settings.json.tmp']);
});

/// <reference types="jest" />
/**
 * Purity guards (AC17, AC20). The play modules in `src/play`, the input
 * logic in `src/input` (finger tracking and swipe classification), the rules
 * in `src/game`, the save logic in `src/save` (`progressStore.ts`, `settingsStore.ts`),
 * the haptics player (`src/haptics/player.ts`) and the sound player and voices
 * (`src/sound/player.ts`, `voices.ts`) stay plain
 * TypeScript: no React, React Native or Expo imports, and no timers in
 * `src/play` or `src/input`. Timing belongs to the components (Reanimated),
 * not the reducer or the gesture logic.
 *
 * Every non-test file under `src/play`, `src/input` and `src/game` is
 * scanned, so a new module is covered without editing this test. `expo-file-system` may only be
 * imported under `src/save/` (the save adapter, `progressFile.ts`), `expo-haptics` only by
 * `src/haptics/device.ts`, and `react-native-audio-api` only by `src/sound/device.ts`.
 *
 * Read-only: this reads source text and adds no test to `src/game`.
 */
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '../../..');
const SRC_DIR = path.join(ROOT, 'src');
const PLAY_DIR = path.join(SRC_DIR, 'play');
const GAME_DIR = path.join(SRC_DIR, 'game');
const INPUT_DIR = path.join(SRC_DIR, 'input');
const SAVE_DIR = path.join(SRC_DIR, 'save');
const PROGRESS_STORE = path.join(SAVE_DIR, 'progressStore.ts');
const SETTINGS_STORE = path.join(SAVE_DIR, 'settingsStore.ts');
const HAPTICS_PLAYER = path.join(SRC_DIR, 'haptics', 'player.ts');
const HAPTICS_DEVICE = path.join(SRC_DIR, 'haptics', 'device.ts');
const SOUND_PLAYER = path.join(SRC_DIR, 'sound', 'player.ts');
const SOUND_VOICES = path.join(SRC_DIR, 'sound', 'voices.ts');
const SOUND_DEVICE = path.join(SRC_DIR, 'sound', 'device.ts');

/** `.ts`/`.tsx` files under `dir`, recursively. With `skipTests`, skips `__tests__`, `__testutils__` and other `__` folders. */
function sourceFiles(dir: string, skipTests: boolean): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || (skipTests && e.name.startsWith('__'))) return [];
      return sourceFiles(full, skipTests);
    }
    return /\.tsx?$/.test(e.name) ? [full] : [];
  });
}

/** Strip block and line comments so prose that mentions a forbidden name does not count. */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/** Module specifiers: `import ... from 'x'`, `import 'x'`, `export ... from 'x'`, `require('x')`, `import('x')`. */
function specifiers(src: string): string[] {
  const code = stripComments(src);
  const patterns = [
    /\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\b(?:require|import)\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  return patterns.flatMap((re) => [...code.matchAll(re)].map((m) => m[1]));
}

const FORBIDDEN_IMPORT = [/^react($|-native|\/)/, /^react-native-/, /^expo($|-|\/)/, /^@expo\//];
const TIMERS = /\b(setTimeout|setInterval|requestAnimationFrame)\b/;
const FILE_SYSTEM = /^expo-file-system($|\/)/;
const HAPTICS = /^expo-haptics($|\/)/;
const AUDIO = /^react-native-audio-api($|\/)/;

const rel = (f: string) => path.relative(ROOT, f);
const base = (f: string) => path.basename(f).replace(/\.tsx?$/, '');

describe('purity (AC17, AC20)', () => {
  const play = sourceFiles(PLAY_DIR, true);
  const game = sourceFiles(GAME_DIR, true);
  const input = sourceFiles(INPUT_DIR, true);

  it('the scans read the files they are meant to', () => {
    expect(play.map(base)).toEqual(
      expect.arrayContaining(['session', 'boardView', 'layout', 'startField', 'progress', 'worlds']),
    );
    expect(play.some((f) => f.includes(`${path.sep}__tests__${path.sep}`))).toBe(false);
    expect(game.map(base)).toEqual(expect.arrayContaining(['rules', 'solver', 'rating']));
    expect(input.map(base)).toEqual(expect.arrayContaining(['gesture', 'swipe']));
    expect(input.some((f) => f.includes(`${path.sep}__tests__${path.sep}`))).toBe(false);
    expect(fs.existsSync(PROGRESS_STORE)).toBe(true);
  });

  it('play modules, src/input, src/game, the save stores, the haptics player, the sound player and voices import no React, React Native or Expo; play and input modules use no timers', () => {
    const badImports: string[] = [];
    for (const f of [...play, ...input, ...game, PROGRESS_STORE, SETTINGS_STORE, HAPTICS_PLAYER, SOUND_PLAYER, SOUND_VOICES]) {
      for (const spec of specifiers(fs.readFileSync(f, 'utf8'))) {
        if (FORBIDDEN_IMPORT.some((re) => re.test(spec))) badImports.push(`${rel(f)}: '${spec}'`);
      }
    }

    const timers: string[] = [];
    for (const f of [...play, ...input]) {
      const m = stripComments(fs.readFileSync(f, 'utf8')).match(TIMERS);
      if (m) timers.push(`${rel(f)}: ${m[1]}`);
    }

    expect(badImports).toEqual([]);
    expect(timers).toEqual([]);
  });

  it('expo-file-system is imported only under src/save/', () => {
    const candidates = [
      ...sourceFiles(SRC_DIR, false),
      path.join(ROOT, 'App.tsx'),
      path.join(ROOT, 'index.ts'),
    ];
    const hits = candidates.filter((f) =>
      specifiers(fs.readFileSync(f, 'utf8')).some((spec) => FILE_SYSTEM.test(spec)),
    );

    expect(hits.map(rel)).toContain(path.join('src', 'save', 'progressFile.ts'));
    expect(hits.filter((f) => !f.startsWith(SAVE_DIR + path.sep)).map(rel)).toEqual([]);
  });

  it('expo-haptics is imported only by src/haptics/device.ts (AC21)', () => {
    const candidates = [...sourceFiles(SRC_DIR, false), path.join(ROOT, 'App.tsx'), path.join(ROOT, 'index.ts')];
    const hits = candidates.filter((f) =>
      specifiers(fs.readFileSync(f, 'utf8')).some((spec) => HAPTICS.test(spec)),
    );
    expect(hits).toEqual([HAPTICS_DEVICE]);
  });

  it('react-native-audio-api is imported only by src/sound/device.ts (sound spec, AC20)', () => {
    const candidates = [...sourceFiles(SRC_DIR, true), path.join(ROOT, 'App.tsx'), path.join(ROOT, 'index.ts')];
    const hits = candidates.filter((f) =>
      specifiers(fs.readFileSync(f, 'utf8')).some((spec) => AUDIO.test(spec)),
    );
    expect(hits).toEqual([SOUND_DEVICE]);
  });

  // Loaded later, a missing audio module would be a fatal error (`device.ts`).
  it.each([
    ['App.tsx', 'sounds', './src/sound/sounds'],
    ['src/sound/sounds.ts', 'device', './device'],
  ])('%s imports %s at the top, so the audio module is looked for at launch (sound spec, AC17)', (file, name, from) => {
    const code = stripComments(fs.readFileSync(path.join(ROOT, file), 'utf8'));
    const imports = [...code.matchAll(/^import \{([^}]*)\} from '([^']+)';/gm)].filter((m) => m[2] === from);
    expect(imports.flatMap((m) => m[1].split(',').map((s) => s.trim()))).toContain(name);
  });
});

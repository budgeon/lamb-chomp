/// <reference types="jest" />
/**
 * No ads or IAP in this build (AC12, D6, D9). The app's only ad placement is
 * the rewarded hint in `config.ts`, which is configuration, not an SDK; coin
 * packs and remove-ads come in a later native run (RevenueCat).
 *
 * - `package.json` lists no ad or in-app-purchase SDK.
 * - No app source (`src/` outside test folders, `App.tsx`, `index.ts`) imports
 *   one, or names a forced ad format (interstitial, banner, app-open) in code.
 *   Comments are stripped first, so prose such as the explanation in
 *   `config.ts` does not count.
 *
 * Read-only: reads files, writes nothing.
 */
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '../../..');

/** Ad and in-app-purchase SDKs (package names). */
const FORBIDDEN_PACKAGE =
  /^(react-native-google-mobile-ads|expo-ads-.*|react-native-admob|.*admob.*|react-native-fbads|.*applovin.*|.*ironsource.*|.*unity-ads.*|react-native-purchases(-ui)?|@revenuecat\/.*|expo-iap|react-native-iap|expo-in-app-purchases)$/i;

/** Forced ad formats, as words in code. */
const FORBIDDEN_FORMAT = /interstitial|banner|app-?open/i;

type PackageJson = { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };

/** Every dependency name in a package.json that is an ad or IAP SDK. */
function forbiddenDependencies(pkg: PackageJson): string[] {
  const names = [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})];
  return names.filter((n) => FORBIDDEN_PACKAGE.test(n));
}

/** Strip block and line comments (as in `purity.test.ts`). */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/** Module specifiers imported or required by `code` (comments already stripped). */
function specifiers(code: string): string[] {
  const patterns = [
    /\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\b(?:require|import)\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  return patterns.flatMap((re) => [...code.matchAll(re)].map((m) => m[1]));
}

/** Package name of a module specifier (`@scope/name/x` -> `@scope/name`, `name/x` -> `name`). */
function packageOf(spec: string): string {
  const parts = spec.split('/');
  return spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

/** `.ts`/`.tsx` files under `dir`, skipping `__tests__`, `__testutils__` and other `__` folders. */
function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name.startsWith('__') || e.name === 'node_modules' ? [] : sourceFiles(full);
    return /\.tsx?$/.test(e.name) ? [full] : [];
  });
}

/** Problems in one source file's text: ad/IAP SDK imports and forced ad formats in code. */
function sourceProblems(file: string, src: string): string[] {
  const code = stripComments(src);
  const problems: string[] = [];
  for (const spec of specifiers(code)) {
    if (FORBIDDEN_PACKAGE.test(packageOf(spec))) problems.push(`${file}: imports ad/IAP SDK "${spec}"`);
  }
  code.split('\n').forEach((line, i) => {
    if (FORBIDDEN_FORMAT.test(line)) problems.push(`${file}:${i + 1}: forced ad format: ${line.trim()}`);
  });
  return problems;
}

const PKG: PackageJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const APP_FILES = [...sourceFiles(path.join(ROOT, 'src')), path.join(ROOT, 'App.tsx'), path.join(ROOT, 'index.ts')];

describe('no ads or IAP (AC12)', () => {
  it('package.json has no ad or IAP SDK', () => {
    expect(forbiddenDependencies(PKG)).toEqual([]);
  });

  it('the dependency check catches an ad or IAP SDK', () => {
    for (const sdk of [
      'react-native-purchases',
      'expo-iap',
      'react-native-iap',
      'react-native-google-mobile-ads',
      'expo-ads-admob',
      '@revenuecat/purchases-js',
    ]) {
      const copy: PackageJson = { ...PKG, dependencies: { ...PKG.dependencies, [sdk]: '*' } };
      expect(forbiddenDependencies(copy)).toEqual([sdk]);
    }
  });

  it('the scan reads the app sources', () => {
    const rel = APP_FILES.map((f) => path.relative(ROOT, f));
    expect(rel).toEqual(expect.arrayContaining(['App.tsx', path.join('src', 'economy', 'config.ts')]));
    expect(rel.some((f) => f.includes('__tests__'))).toBe(false);
  });

  it('no app source imports an ad or IAP SDK or names a forced ad format in code', () => {
    const problems = APP_FILES.flatMap((f) => sourceProblems(path.relative(ROOT, f), fs.readFileSync(f, 'utf8')));
    expect(problems).toEqual([]);
  });

  it('the source scan catches an SDK import and a forced format, and ignores comments', () => {
    expect(sourceProblems('x.ts', "import Purchases from 'react-native-purchases';")).toHaveLength(1);
    expect(sourceProblems('x.ts', "import { BannerAd } from 'react-native-google-mobile-ads';")).toHaveLength(2);
    expect(sourceProblems('x.ts', "const kind = 'app-open';")).toHaveLength(1);
    expect(sourceProblems('x.ts', '// no interstitials here\n/* nor banners */ const ok = 1;')).toEqual([]);
  });
});

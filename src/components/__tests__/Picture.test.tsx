/// <reference types="jest" />
/**
 * No picture in the app has a mask (art run 4: AC23). React Native hides the overflow of
 * every `Image`; on iOS that is a mask for each picture in every frame, and the field list
 * scrolled at a third of the speed. One masked picture is enough to spoil others: its view
 * is used again, with the mask at its old size (seen: Shop rows with half an outline).
 *
 * What it cannot model: how iOS draws and reuses the views (Verify: scroll recordings and
 * screenshots of the Shop after changing tabs).
 */
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

import { pictures, render, styleOf, unmount } from '../__testutils__/render';
import { Picture } from '../Picture';

afterEach(unmount);

const SRC = join(__dirname, '../..');
/** The app's own source files, from the root of the project. */
const files = ['../App.tsx', ...readdirSync(SRC, { recursive: true, encoding: 'utf8' })].filter(
  (file) => /\.tsx?$/.test(file) && !file.includes('__'),
);
/** Packages with a picture view of their own: `expo-image`, `react-native-fast-image` and their like. */
const IMAGE_PACKAGE = /^(@[\w-]+\/)?(expo-image|react-native-[\w-]*image[\w-]*)(\/|$)/;
/**
 * Every way round `Picture`: `Image` or `ImageBackground` from any package, all of React
 * Native (default, `* as`, `require`), a file inside it, `Animated.Image`, or another
 * package's pictures. Types are fine.
 */
function usesImage(source: string): boolean {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
  const named = /\bImage(Background)?\b/;
  const outside = (from: string) => !from.startsWith('.');
  const isPictures = (from: string) => from.startsWith('react-native/') || IMAGE_PACKAGE.test(from);
  return (
    [...code.matchAll(/\b(?:import|export)\s+([^;'"]*?)\s*from\s*['"]([^'"]+)['"]/g)].some(([, names, from]) => {
      if (/^type\b/.test(names)) return false;
      const whole = from === 'react-native' && !names.startsWith('{');
      return whole || isPictures(from) || (outside(from) && named.test(names));
    }) ||
    [...code.matchAll(/\b(?:require|import)\s*\(\s*['"`]([^'"`]+)['"`]/g)].some(([, from]) => from === 'react-native' || isPictures(from)) ||
    /\bAnimated\s*\.\s*Image\b/.test(code) ||
    // Taken out of `Animated`.
    /\{[^{}]*\bImage(Background)?\b[^{}]*\}\s*=[^=>]/.test(code)
  );
}

it('a picture has no mask, whatever style it is given', () => {
  const [picture] = pictures(render(<Picture source={1} style={{ width: 9, height: 7, overflow: 'hidden' }} />));
  expect(styleOf(picture)).toEqual({ width: 9, height: 7, overflow: 'visible' });
  expect(picture.props).toMatchObject({ resizeMode: 'stretch' });
});

it('every picture in the app is a `Picture`', () => {
  expect(files.length).toBeGreaterThan(50);
  expect(files.filter((file) => usesImage(readFileSync(join(SRC, file), 'utf8')))).toEqual(['components/Picture.tsx']);
});

it.each([
  "import { Image, View } from 'react-native';",
  "import { View,\n  ImageBackground } from 'react-native';",
  "import * as RN from 'react-native';",
  'const a = <Animated.Image />;',
  "const { Image } = require('react-native');",
  "const a = require('react-native').Image;",
  'const a = require("react-native").Image;',
  "const a = (await import('react-native')).Image;",
  "import RN from 'react-native';",
  "import RN, { View } from 'react-native';",
  "import Image from 'react-native/Libraries/Image/Image';",
  "import Pic from 'react-native/Libraries/Image/Image';",
  "const a = require('react-native/Libraries/Image/Image').default;",
  'import { Image } from "react-native"',
  "export { Image } from 'react-native';",
  "export * from 'react-native';",
  "import { Image } from 'expo-image';",
  "import { Image as Pic } from 'expo-image';",
  "import * as Pics from 'expo-image';",
  "const { Image } = require('expo-image');",
  "import FastImage from 'react-native-fast-image';",
  "import FastImage from '@d11/react-native-fast-image';",
  'const { Image: Pic } = Animated;',
])('another way to show one is caught: %s', (code) => {
  expect(usesImage(code)).toBe(true);
});

it.each([
  "import type { ImageProps } from 'react-native';",
  "import type { Image } from 'react-native';",
  "import { StyleSheet, View } from 'react-native';",
  "import type { ImageSourcePropType } from 'react-native';\nimport { View } from 'react-native';",
  "import { UI_IMAGES } from '../theme/uiImages';\nimport { Picture } from './Picture';",
  "const star = require('../../assets/ui/star-on-12.png');",
  "/** Never use `Image` itself: import { Image } from 'react-native'; */",
])('what the app may do is not: %s', (code) => {
  expect(usesImage(code)).toBe(false);
});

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
/** Takes `Image`, `ImageBackground` or all of React Native: a way round `Picture`. */
const usesImage = (code: string) =>
  [...code.matchAll(/import ([^;]*?) from 'react-native';/g)].some(([, names]) =>
    names.startsWith('type') ? false : /\bImage(Background)?\b|\*/.test(names),
  ) || /Animated\.Image\b/.test(code);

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
])('another way to show one is caught: %s', (code) => {
  expect(usesImage(code)).toBe(true);
});

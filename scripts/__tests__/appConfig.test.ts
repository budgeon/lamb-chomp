/// <reference types="jest" />
/**
 * `app.json` points at the exported icons and splash picture, and the splash looks
 * the way it was approved (icon run: AC6, AC13, AC14, AC15). The audio package is
 * pinned and asks for no permission (sound run: AC19).
 */
import { existsSync, readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { PNG } from 'pngjs';

import manifest from '../../assets/icon/manifest.json';
import { PAGE_FILLS } from '../../src/play/pageArt';
import { ICON_CANVASES } from '../iconArt';

const ROOT = join(__dirname, '..', '..');
/** The narrowest window the splash must fit, in points. */
const NARROWEST = 320;
/** Android 12 and later show only this circle of the splash picture, in dp. */
const ANDROID_CIRCLE = 192;

interface Splash {
  image: string;
  imageWidth: number;
  backgroundColor: string;
  dark?: unknown;
  enableFullScreenImage_legacy?: boolean;
  android?: { imageWidth?: number; dark?: unknown };
  ios?: { dark?: unknown };
}
interface Config {
  icon: string;
  userInterfaceStyle: string;
  ios: { icon: unknown };
  android: { adaptiveIcon: unknown };
  web: { favicon: string };
  plugins: (string | [string, unknown])[];
}

const { expo } = JSON.parse(readFileSync(join(ROOT, 'app.json'), 'utf8')) as { expo: Config };
const splashes = expo.plugins.filter((plugin) => [plugin].flat()[0] === 'expo-splash-screen');
const splash = splashes[0][1] as Splash;

/** Every text in a JSON value. */
function texts(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  return value !== null && typeof value === 'object' ? Object.values(value).flatMap(texts) : [];
}

describe('the pictures in app.json (AC14, AC15)', () => {
  it('every picture path exists and is in the manifest', () => {
    const paths = texts(expo).filter((text) => /\.(png|jpe?g|webp|icon)$/i.test(text));
    expect(paths).toHaveLength(9);
    const known = Object.keys(manifest.files).map((file) => `./assets/icon/${file}`);
    expect(paths.filter((path) => !known.includes(path))).toEqual([]);
    expect(paths.filter((path) => !existsSync(join(ROOT, path)))).toEqual([]);
    expect(known.filter((path) => !paths.includes(path))).toEqual([]);
  });

  it('each picture is used where it belongs, with no flat colour behind the Android icon', () => {
    expect(expo.icon).toBe('./assets/icon/icon.png');
    expect(expo.ios.icon).toEqual({
      light: './assets/icon/icon.png',
      dark: './assets/icon/icon-dark.png',
      tinted: './assets/icon/icon-tinted.png',
    });
    expect(expo.android.adaptiveIcon).toEqual({
      foregroundImage: './assets/icon/android-foreground.png',
      backgroundImage: './assets/icon/android-background.png',
      monochromeImage: './assets/icon/android-monochrome.png',
    });
    expect(expo.web.favicon).toBe('./assets/icon/favicon.png');
    expect(splash.image).toBe('./assets/icon/splash.png');
  });

  it('no picture sits directly in assets/: the placeholders are gone', () => {
    expect(readdirSync(join(ROOT, 'assets')).filter((file) => /\.png$/i.test(file))).toEqual([]);
  });
});

describe('the splash screen (AC6, AC7, AC13)', () => {
  it('is set up once, in the colour of the top of the sky', () => {
    expect(splashes).toHaveLength(1);
    expect(splash.backgroundColor).toBe(PAGE_FILLS.skyTop);
  });

  it('shows the picture at its own size, which fits the narrowest window', () => {
    expect(splash.imageWidth).toBe(280);
    expect(splash.imageWidth).toBe(ICON_CANVASES.splash.width);
    expect(splash.imageWidth).toBeLessThanOrEqual(NARROWEST);
    expect(splash.enableFullScreenImage_legacy).toBeUndefined();
  });

  it('is not cut by the 192 dp circle on Android', () => {
    const { width, data } = PNG.sync.read(readFileSync(join(ROOT, splash.image)));
    let farthest = 0;
    for (let i = 0; i < width * width; i++) {
      if (data[i * 4 + 3] === 0) continue;
      farthest = Math.max(farthest, Math.hypot((i % width) + 0.5 - width / 2, Math.floor(i / width) + 0.5 - width / 2));
    }
    expect(farthest).toBeGreaterThan(0);
    const shown = splash.android?.imageWidth ?? splash.imageWidth;
    expect((farthest / width) * shown).toBeLessThanOrEqual(ANDROID_CIRCLE / 2);
  });

  it('is always light: a dark splash would make iOS switch the whole app', () => {
    expect([splash.dark, splash.ios?.dark, splash.android?.dark]).toEqual([undefined, undefined, undefined]);
    expect(expo.userInterfaceStyle).toBe('light');
  });
});

describe('the audio package (sound run: AC19)', () => {
  const AUDIO = 'react-native-audio-api';
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
    dependencies: Record<string, string>;
    [AUDIO]?: unknown;
  };

  it('is set up once, with background sound, permissions and extra decoders off: the first is on by default', () => {
    expect(expo.plugins.filter((plugin) => [plugin].flat()[0] === AUDIO)).toEqual([
      [
        AUDIO,
        {
          iosBackgroundMode: false,
          androidPermissions: [],
          androidForegroundService: false,
          enableFFmpeg: false,
          disableStaticExternalLibs: true,
        },
      ],
    ]);
  });

  it('is pinned to the version tested on the phone', () => {
    expect(pkg.dependencies[AUDIO]).toBe('1.0.3');
  });

  it('has the same build options in package.json, where the native builds read them', () => {
    expect(pkg[AUDIO]).toEqual({ enableFFmpeg: false, disableStaticExternalLibs: true });
  });
});

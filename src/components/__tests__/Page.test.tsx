/// <reference types="jest" />
/**
 * The dawn page's views (art run 3: AC2, AC4, AC11).
 *
 * What this models: the real `Page` rendered with `test-renderer` at a set window
 * size and safe area, its styles read back from the host views and its pictures
 * from the files they point to. Where the pieces go is `pageArt.test.ts`; when the
 * page appears and what makes it render is `App.page.test.tsx`. Not modelled:
 * pixels (`pageContrast.test.ts` and screenshots) and real touches.
 */
import { act } from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';

import { PAGE_FILLS, PAGE_PARTS, pageLayout } from '../../play/pageArt';
import type { PagePart } from '../../play/pageArt';
import { Page } from '../Page';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const HORIZON = 149;
const WINDOWS = [
  { name: 'iPhone SE', width: 375, height: 667, scale: 2, bottom: 0 },
  { name: 'Pro Max', width: 440, height: 956, scale: 3, bottom: 34 },
  // Wider than the pictures: mirrored copies at both sides.
  { name: 'iPad', width: 1032, height: 1376, scale: 2, bottom: 20 },
  { name: 'iPad on its side', width: 1376, height: 1032, scale: 2, bottom: 20 },
];

let root: Root;
beforeEach(() => {
  root = createRoot();
});
afterEach(() => {
  act(() => root.unmount());
  jest.restoreAllMocks();
});

const style = (n: TestInstance) => StyleSheet.flatten(n.props.style);
const isPicture = (n: TestInstance) => n.props.source !== undefined;

function renderPage({ width, height, scale, bottom }: (typeof WINDOWS)[number], fontScale = 1): TestInstance {
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height, scale, fontScale });
  const metrics = { frame: { x: 0, y: 0, width, height }, insets: { top: 20, left: 0, right: 0, bottom } };
  act(() =>
    root.render(
      <SafeAreaProvider initialMetrics={metrics}>
        <Page horizon={HORIZON} />
      </SafeAreaProvider>,
    ),
  );
  const [page] = root.container.queryAll((n) => n.props.accessibilityElementsHidden === true);
  if (!page) throw new Error('no page');
  return page;
}

/** One child of the page, read back as an item of `pageLayout`. */
function read(child: TestInstance) {
  const { left, top, width, height, backgroundColor, overflow } = style(child);
  const at = { left, top, width, height };
  const [picture] = child.queryAll(isPicture);
  if (!picture) {
    const fills = Object.keys(PAGE_FILLS) as (keyof typeof PAGE_FILLS)[];
    return { fill: fills.find((name) => PAGE_FILLS[name] === backgroundColor), ...at };
  }
  expect(overflow).toBe('hidden');
  const [source] = [picture.props.source].flat() as { testUri: string }[];
  const part = source.testUri.split('assets/page/')[1].replace('.png', '') as PagePart;
  const own = style(picture);
  // Always the exported size, turned over at most: never stretched.
  expect(own).toMatchObject({ width: PAGE_PARTS[part].width, height: PAGE_PARTS[part].height });
  const scales = Object.assign({ scaleX: 1, scaleY: 1 }, ...((own.transform as object[] | undefined) ?? []));
  return {
    part,
    ...at,
    dx: own.left,
    dy: own.top,
    ...(scales.scaleX === -1 ? { flipX: true } : {}),
    ...(scales.scaleY === -1 ? { flipY: true } : {}),
  };
}

describe.each(WINDOWS)('the page on $name', (win) => {
  it('shows every piece of the layout in order, where it says (AC11)', () => {
    const items = pageLayout(win, HORIZON, win.scale);
    expect(new Set(items.flatMap((i) => ('part' in i ? [i.part] : []))).size).toBe(5);
    expect((renderPage(win).children as TestInstance[]).map(read)).toEqual(items);
  });

  it('takes no touches and is hidden from VoiceOver and Maestro (AC2, AC4)', () => {
    const page = renderPage(win);
    expect(style(page)).toMatchObject({ position: 'absolute', overflow: 'hidden', pointerEvents: 'none' });
    expect(page.props).toMatchObject({
      accessible: false,
      accessibilityElementsHidden: true,
      importantForAccessibility: 'no-hide-descendants',
    });
    for (const n of [page, ...page.queryAll(() => true)]) {
      expect(n.props.testID).toBeUndefined();
      expect(n.props.accessibilityLabel).toBeUndefined();
      if (isPicture(n)) expect(n.props).toMatchObject({ accessible: false, fadeDuration: 0 });
    }
  });
});

it('the iPad page has mirrored copies', () => {
  const flipped = (renderPage(WINDOWS[2]).children as TestInstance[]).map(read).filter((i) => 'flipX' in i);
  expect(flipped.length).toBeGreaterThan(0);
});

describe('the system text size (AC13)', () => {
  const [se] = WINDOWS;
  const shown = (page: TestInstance) => (page.children as TestInstance[]).map(read);
  const hasSun = (page: TestInstance) => shown(page).some((i) => 'part' in i && i.part === 'page-sun');

  it('reaches the layout: larger text has no sun behind it', () => {
    const page = renderPage(se, 1.235);
    expect(hasSun(page)).toBe(false);
    expect(shown(page)).toEqual(pageLayout(se, HORIZON, se.scale, 1.235));
  });

  it('a change while the app is open takes the sun away and brings it back', () => {
    const page = renderPage(se);
    const { width, height, scale } = se;
    const setTextSize = (fontScale: number) => {
      const window = { width, height, scale, fontScale };
      jest.mocked(Dimensions.get).mockReturnValue(window);
      act(() => Dimensions.set({ window, screen: window }));
    };
    expect(hasSun(page)).toBe(true);
    setTextSize(1.118);
    expect(hasSun(page)).toBe(false);
    setTextSize(1);
    expect(hasSun(page)).toBe(true);
  });
});

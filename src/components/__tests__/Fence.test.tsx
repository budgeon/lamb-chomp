/// <reference types="jest" />
/**
 * The drawn fence's views (art run 3: AC2, AC4, AC5, AC6).
 *
 * What this models: the real `FenceBack`, `FenceFront` and `FenceSwatch` rendered
 * with `test-renderer`. Styles are read from the host views, and pictures from the
 * files they point to. Where the parts go is `fenceArt.test.ts`. Not modelled:
 * pixels and real touches (screenshots and Maestro on the device).
 */
import { act } from 'react';
import type { ReactElement } from 'react';
import { PixelRatio, StyleSheet } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';

import { defaultEquipped } from '../../economy/catalog';
import { ECONOMY } from '../../economy/config';
import { FENCE_IDS, FENCE_PARTS, fenceLayout, fenceSwatch } from '../../play/fenceArt';
import type { FencePart } from '../../play/fenceArt';
import type { Placed } from '../../play/pictureParts';
import { resolveLook } from '../../theme/cosmetics';
import { FenceBack, FenceFront, FenceSwatch } from '../Fence';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** A 5 x 6 field on the iPhone SE. */
const [W, H] = [305, 366];

let root: Root;
beforeEach(() => {
  root = createRoot();
});
afterEach(() => {
  act(() => root.unmount());
});

/** Renders one layer and returns its outer view. */
function layer(element: ReactElement): TestInstance {
  act(() => root.render(element));
  const [outer] = root.container.children;
  if (!outer || typeof outer === 'string') throw new Error('nothing rendered');
  return outer;
}
const style = (n: TestInstance) => StyleSheet.flatten(n.props.style);
const pictures = (n: TestInstance) => n.queryAll((c) => c.props.source !== undefined);
const partOf = (image: TestInstance) =>
  ([image.props.source].flat()[0] as { testUri: string }).testUri
    .split('assets/fences/')[1]
    .replace('.png', '') as FencePart;

/** What a picture shows, read back as the layout's window and offset. */
function placed(image: TestInstance, outer: TestInstance): Placed<FencePart> {
  const part = partOf(image);
  const at = style(image);
  const parent = image.parent!;
  if (parent === outer) {
    const { left, top, width, height } = at;
    return { part, left, top, width, height, dx: 0, dy: 0 } as Placed<FencePart>;
  }
  const { left, top, width, height, overflow } = style(parent);
  expect(overflow).toBe('hidden');
  return { part, left, top, width, height, dx: at.left, dy: at.top } as Placed<FencePart>;
}

const LAYERS = FENCE_IDS.flatMap((id) => {
  const { back, front } = fenceLayout(id, W, H, PixelRatio.get());
  return [
    { name: `${id} back`, element: <FenceBack id={id} width={W} height={H} />, parts: back },
    { name: `${id} front`, element: <FenceFront id={id} width={W} height={H} />, parts: front },
    { name: `${id} swatch`, element: <FenceSwatch id={id} size={32} />, parts: fenceSwatch(id, 32) },
  ];
});

describe.each(LAYERS)('$name', ({ element, parts }) => {
  it('shows every part of the layout in order, where it says (AC5)', () => {
    const outer = layer(element);
    expect(pictures(outer).map((image) => placed(image, outer))).toEqual(parts);
  });

  it('draws every picture at its exported size, cut only by its window (AC6)', () => {
    for (const image of pictures(layer(element))) {
      const { width, height } = FENCE_PARTS[partOf(image)];
      expect(style(image)).toMatchObject({ position: 'absolute', width, height });
      expect(style(image).transform).toBeUndefined();
      expect(image.props.fadeDuration).toBe(0);
    }
  });

  it('takes no touches and is hidden from VoiceOver and Maestro (AC2, AC4)', () => {
    const outer = layer(element);
    // On the outer view, so nothing inside it can be touched or read either.
    expect(style(outer).pointerEvents).toBe('none');
    expect(outer.props).toMatchObject({
      accessible: false,
      accessibilityElementsHidden: true,
      importantForAccessibility: 'no-hide-descendants',
    });
    for (const n of [outer, ...outer.queryAll(() => true)]) {
      expect(n.props.accessible ?? false).toBe(false);
      for (const prop of ['testID', 'accessibilityLabel', 'alt', 'onLayout', 'onClick']) {
        expect(n.props[prop]).toBeUndefined();
      }
    }
  });
});

describe('the board layers', () => {
  it.each(LAYERS.filter(({ name }) => !name.endsWith('swatch')))(
    '$name: the layer itself does not clip, so the fence shows outside the grid',
    ({ element }) => {
      expect(style(layer(element)).overflow).toBeUndefined();
    },
  );

  it.each(FENCE_IDS)('%s: the grass verge lies under the far fence', (id) => {
    const verge = layer(<FenceBack id={id} width={W} height={H} />).children[0] as TestInstance;
    expect(pictures(verge)).toEqual([]);
    expect(style(verge)).toEqual({
      position: 'absolute',
      left: -17,
      top: -9,
      width: W + 34,
      height: H + 31,
      borderRadius: 6,
      borderWidth: 2,
      borderColor: '#3d793d',
      backgroundColor: '#5d9b43',
    });
  });

  it.each(['fence-unknown', 'toString', 'paddock-moonlit'])('an unknown id shows Timber Rail (%s)', (id) => {
    const look = resolveLook({ ...defaultEquipped(ECONOMY.catalog), paddock: 'paddock-autumn', fence: id });
    const files = pictures(layer(<FenceBack id={look.fence.id} width={W} height={H} />)).map(partOf);
    expect(files.length).toBeGreaterThan(0);
    expect(files.filter((part) => !part.startsWith('timber-'))).toEqual([]);
  });
});

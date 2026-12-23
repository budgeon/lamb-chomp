/// <reference types="jest" />
/**
 * The drawn panel's views (art run 4: AC15): the rendered windows and pictures worked
 * out for a parent of a set size, against `panelWindows`, whose pixels
 * `panelJoins.test.ts` measures. The rounding to pixels is Yoga's (Verify).
 */
import { act } from 'react';
import type { TestInstance } from 'test-renderer';

import { BODY_INSET, CORNERS, HAS_SHADOW, PANEL_BODY, PANEL_FAMILY, PANEL_MARGIN, PANEL_SHADOW, PANEL_VARIANTS, UI_PARTS, panelWindows, ruleWindows } from '../../play/uiArt';
import { panelVariant, uiPart } from '../__testutils__/glyphs';
import { pictures, render, styleOf, unmount } from '../__testutils__/render';
import { Drawing, Rule } from '../Drawing';
import { PRESSED_STYLE, Panel } from '../Panel';

afterEach(unmount);

interface Frame {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The frame of an absolutely placed view in a parent, as Yoga works it out. */
function frame(n: TestInstance, parent: Pick<Frame, 'width' | 'height'>): Frame {
  const s = styleOf(n);
  expect(s.position).toBe('absolute');
  const points = (value: unknown, whole: number) =>
    typeof value === 'string' ? (Number.parseFloat(value) / 100) * whole : (value as number | undefined);
  const side = (from: unknown, to: unknown, size: unknown, whole: number): [number, number] => {
    const [a, b, c] = [points(from, whole), points(to, whole), points(size, whole)];
    const length = c ?? whole - a! - b!;
    return [a ?? whole - b! - length, length];
  };
  const [left, width] = side(s.left, s.right, s.width, parent.width);
  const [top, height] = side(s.top, s.bottom, s.height, parent.height);
  // A negative margin at the right or bottom makes a view without a size of its own larger.
  const [right, bottom] = [Number(s.marginRight ?? 0), Number(s.marginBottom ?? 0)];
  if (right || bottom) expect([s.width, s.height]).toEqual([undefined, undefined]);
  return { left, top, width: width - right, height: height - bottom };
}

/** Points by which a window reaches past the middle, under the window drawn after it. */
const LAP = 1;

const panelIn = (root: TestInstance) => root.queryAll((n) => panelVariant(n) !== null)[0];

describe.each(PANEL_VARIANTS)('%s', (variant) => {
  const { min, arm } = PANEL_FAMILY[variant];
  const sizes = [
    [min.width, min.height],
    [min.width + 11, min.height + 3],
    [2 * arm.width, 2 * arm.height],
  ];

  it('shows the four windows of `panelWindows`, each picture at its own size (AC15)', () => {
    const panel = panelIn(render(<Panel variant={variant} />));
    for (const [w, h] of sizes) {
      const outer = frame(panel, { width: w, height: h });
      expect(outer).toEqual({ left: -PANEL_MARGIN, top: -PANEL_MARGIN, width: w + 2 * PANEL_MARGIN, height: h + 2 * PANEL_MARGIN });
      const shown = pictures(panel).map((picture) => {
        const window = picture.parent!;
        expect(styleOf(window).overflow).toBe('hidden');
        const at = frame(window, outer);
        const own = frame(picture, at);
        const part = uiPart(picture)!;
        expect({ width: own.width, height: own.height }).toEqual({ width: UI_PARTS[part].width, height: UI_PARTS[part].height });
        return { part, left: outer.left + at.left, top: outer.top + at.top, width: at.width, height: at.height, dx: own.left, dy: own.top };
      });
      // At 2x a size in whole points is always cut at a whole pixel.
      const lapped = panelWindows(variant, w, h, 2).map((at) => ({
        ...at,
        width: at.width + (at.part.at(-1) === 'l' ? LAP : 0),
        height: at.height + (at.part.at(-2) === 't' ? LAP : 0),
      }));
      expect(shown).toEqual(lapped);
    }
    expect(pictures(panel)).toHaveLength(CORNERS.length);
  });

  // Seen on the SE: a light line one pixel wide through the middle of half the tiles.
  it.each([2, 3])('leaves no gap between its windows wherever the parent starts, at %dx (AC16)', (scale) => {
    const panel = panelIn(render(<Panel variant={variant} />));
    const px = (v: number) => Math.round(v * scale);
    // As Yoga: the position in the parent and the edges on the screen are rounded apart.
    const rounded = (at: number, size: number, parentOnScreen: number) => {
      const start = parentOnScreen + at;
      return { from: px(at), to: px(at) + px(start + size) - px(start) };
    };
    const gaps: string[] = [];
    for (let offset = 0; offset < 1; offset += 1 / 12) {
      for (let more = 0; more < 2; more += 1 / 8) {
        const outer = frame(panel, { width: min.width + more, height: min.height + more });
        const [tl, tr, bl, br] = pictures(panel).map((picture) => {
          const at = frame(picture.parent!, outer);
          return { x: rounded(at.left, at.width, offset + outer.left), y: rounded(at.top, at.height, offset + outer.top) };
        });
        if (tl.x.to < tr.x.from || bl.x.to < br.x.from || tl.y.to < bl.y.from || tr.y.to < br.y.from) gaps.push(`${offset} ${more}`);
      }
    }
    expect(gaps).toEqual([]);
  });

  // Pictures are decoded apart from the first drawing: seen on the SE, "Restart" without its button.
  it.each([false, true])('has a plain body right behind the pictures, over any shadow (pressed: %s)', (pressed) => {
    const panel = panelIn(render(<Panel variant={variant} pressed={pressed} />));
    const children = panel.children as TestInstance[];
    expect(children).toHaveLength((HAS_SHADOW[variant] && !pressed ? 1 : 0) + 1 + CORNERS.length);
    const body = children[children.length - CORNERS.length - 1];
    expect(pictures(body)).toEqual([]);
    expect(styleOf(body)).toMatchObject({ backgroundColor: PANEL_BODY[variant], borderRadius: PANEL_FAMILY[variant].radius - BODY_INSET });
    // For a panel of 100 x 48, in the view that starts 3 pt outside it.
    const at = PANEL_MARGIN + BODY_INSET;
    expect(frame(body, { width: 106, height: 54 })).toEqual({ left: at, top: at, width: 100 - 2 * BODY_INSET, height: 48 - 2 * BODY_INSET });
  });

  it('has a shadow only where it should, behind the pictures, and none while pressed', () => {
    const shadow = (pressed: boolean) => {
      const panel = panelIn(render(<Panel variant={variant} pressed={pressed} />));
      expect(styleOf(panel).transform).toEqual(pressed ? PRESSED_STYLE.transform : undefined);
      const [first] = panel.children as TestInstance[];
      return styleOf(first).backgroundColor === PANEL_SHADOW.colour ? { style: styleOf(first), at: frame(first, { width: 106, height: 54 }) } : null;
    };
    expect(shadow(true)).toBeNull();
    const plain = shadow(false);
    expect(plain !== null).toBe(HAS_SHADOW[variant]);
    if (!plain) return;
    expect(plain.style.borderRadius).toBe(PANEL_FAMILY[variant].radius);
    // For a panel of 100 x 48, in the view that starts 3 pt outside it.
    const { left, top, right, bottom } = PANEL_SHADOW;
    expect(plain.at).toEqual({ left: 3 + left, top: 3 + top, width: 100 - left - right, height: 48 - top - bottom });
  });
});

it('takes no touches and is hidden from VoiceOver and Maestro', () => {
  const panel = panelIn(render(<Panel variant="cream" />));
  expect(styleOf(panel).pointerEvents).toBe('none');
  expect(panel.props).toMatchObject({
    accessible: false,
    accessibilityElementsHidden: true,
    importantForAccessibility: 'no-hide-descendants',
  });
  for (const n of [panel, ...panel.queryAll(() => true)]) {
    expect(n.props.testID).toBeUndefined();
    expect(n.props.accessibilityLabel).toBeUndefined();
  }
});

it('a drawing is placed by its own 0,0, at its own size', () => {
  const [picture] = pictures(render(<Drawing part="swatch-sheep" x={10} y={12} />));
  expect(styleOf(picture)).toMatchObject({ position: 'absolute', left: 7, top: 9, width: 38, height: 38 });
});

it.each([288, 343, 1000])('the rule in a parent %d pt wide is `ruleWindows`', (w) => {
  const halves = pictures(render(<Rule y={40} />));
  const outer = frame(halves[0].parent!.parent!, { width: w, height: 44 });
  const shown = halves.map((picture) => {
    const at = frame(picture.parent!, outer);
    const own = frame(picture, at);
    const flip = styleOf(picture).transform ? { flipX: true } : {};
    return { part: uiPart(picture), left: at.left, top: outer.top + at.top - 40, width: at.width, height: at.height, dx: own.left, dy: own.top, ...flip };
  });
  expect(shown).toEqual(ruleWindows(w, 2));
});

describe('a drawing larger or smaller than its pictures reach (Review 1)', () => {
  const laidOut = (n: TestInstance, width: number, height: number) =>
    act(() => n.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width, height } } }));
  const { __DEV__: dev } = globalThis as { __DEV__?: boolean };
  const setDev = (value?: boolean) => Object.assign(globalThis, { __DEV__: value });
  afterEach(() => setDev(dev));
  /** The panel's view reaches 3 pt outside the panel. */
  const outside = (size: number) => size + 2 * PANEL_MARGIN;

  it('is reported once by a development build, which does not stop', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const panel = panelIn(render(<Panel variant="cream" />));
    laidOut(panel, outside(512), outside(64));
    // Rounded to pixels.
    laidOut(panel, outside(512.33), outside(48));
    expect(warn).not.toHaveBeenCalled();
    laidOut(panel, outside(584), outside(48));
    laidOut(panel, outside(667), outside(48));
    expect(warn.mock.calls).toEqual([[expect.stringContaining('cream cannot be 584 x 48 pt')]]);
    laidOut(panelIn(render(<Panel variant="pill" />)), outside(60), outside(12));
    expect(warn).toHaveBeenLastCalledWith(expect.stringContaining('pill cannot be 60 x 12 pt'));

    const rule = pictures(render(<Rule y={40} />))[0].parent!.parent!;
    warn.mockClear();
    laidOut(rule, 1008, 6);
    expect(warn).not.toHaveBeenCalled();
    laidOut(rule, 1178, 6);
    expect(warn.mock.calls).toEqual([[expect.stringContaining('at most 1008 pt long, not 1178')]]);
  });

  it('is not looked for in a Release build, where iOS is asked for no layout event', () => {
    const asked = () => {
      const root = render(<><Panel variant="cream" /><Rule y={40} /></>);
      return root.queryAll((n) => n.props.onLayout !== undefined).length;
    };
    expect(asked()).toBe(2);
    setDev(false);
    expect(asked()).toBe(0);
  });
});

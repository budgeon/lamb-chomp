/**
 * Works out where every view of a rendered screen stands, in points: the part of flexbox
 * the screens use, with text measured by the shipped fonts. It throws on an alignment or
 * a unit it does not know. `panelLimits.test.tsx` checks it against sizes measured in the app.
 *
 * Not modelled: Yoga's rounding to pixels, baselines (a row's parts start level) and
 * iOS's kerning, about a point on each text.
 */
import { Dimensions, StyleSheet } from 'react-native';
import type { ImageStyle, TextStyle } from 'react-native';
import type { TestInstance } from 'test-renderer';

import { FONTS } from '../../theme/__testutils__/font';
import { INK_FAMILY } from '../../theme/inkFamily';

export interface Frame {
  left: number;
  top: number;
  width: number;
  height: number;
}
type Style = TextStyle & ImageStyle;
type Side = 'Left' | 'Top' | 'Right' | 'Bottom';

const styles = new WeakMap<TestInstance, Style>();
/** Headers that React Native wraps (`inSticky`); its Jest stand-in for `ScrollView` does not. */
const stickyHeaders = new WeakSet<TestInstance>();

const flat = (style: unknown) => (StyleSheet.flatten(style as Style) ?? {}) as Style;
function styleOf(n: TestInstance): Style {
  let style = styles.get(n);
  if (!style) {
    style = flat(n.props.style);
    if (n.parent?.type === 'RCTScrollView') {
      // The stand-in also leaves the content without its style.
      style = flat(n.parent.props.contentContainerStyle);
      for (const i of n.parent.props.stickyHeaderIndices ?? []) stickyHeaders.add(n.children[i] as TestInstance);
    }
    styles.set(n, style);
  }
  return style;
}

const views = (n: TestInstance): TestInstance[] =>
  n.children
    .filter((c): c is TestInstance => typeof c !== 'string')
    .flatMap((c) => (styleOf(c).display === 'contents' ? views(c) : [c]));
const isText = (n: TestInstance) => n.type === 'Text';
const isAbsolute = (n: TestInstance) => styleOf(n).position === 'absolute';
const stringOf = (n: TestInstance | string): string => (typeof n === 'string' ? n : n.children.map(stringOf).join(''));

/** A length in points; a percentage is of `whole`. */
function points(value: unknown, whole: number): number | undefined {
  if (value === undefined || typeof value === 'number') return value;
  if (typeof value === 'string' && /^[\d.]+%$/.test(value)) return (Number.parseFloat(value) / 100) * whole;
  throw new Error(`cannot measure ${JSON.stringify(value)}`);
}
function edge(s: Style, kind: 'padding' | 'margin', side: Side): number {
  const axis = side === 'Left' || side === 'Right' ? 'Horizontal' : 'Vertical';
  return points(s[`${kind}${side}`] ?? s[`${kind}${axis}`] ?? s[kind], NaN) ?? 0;
}
const both = (s: Style, kind: 'padding' | 'margin', axis: 'x' | 'y') =>
  axis === 'x' ? edge(s, kind, 'Left') + edge(s, kind, 'Right') : edge(s, kind, 'Top') + edge(s, kind, 'Bottom');
const clamp = (v: number, min: unknown, max: unknown, whole: number) =>
  Math.max(points(min, whole) ?? 0, Math.min(points(max, whole) ?? Infinity, v));

function textSize(n: TestInstance, room: number): { width: number; height: number } {
  const s = styleOf(n);
  const family = Object.entries(INK_FAMILY).find(([, name]) => name === s.fontFamily)?.[0] as keyof typeof FONTS | undefined;
  if (!family) throw new Error(`"${stringOf(n)}" has no font of ours`);
  const font = FONTS[family];
  const k = n.props.allowFontScaling === false ? 1 : Math.min(Dimensions.get('window').fontScale, n.props.maxFontSizeMultiplier ?? Infinity);
  const size = Number(s.fontSize) * k;
  const wide = (line: string) => font.width(line, size, s.letterSpacing);
  const pad = both(s, 'padding', 'x');
  const lines = font.wrap(stringOf(n), size, n.props.numberOfLines === 1 ? Infinity : room - pad);
  const height = lines.length * (s.lineHeight === undefined ? font.natural * size : s.lineHeight * k);
  return { width: Math.max(...lines.map(wide)) + pad, height: height + both(s, 'padding', 'y') };
}

/** A view's width when nothing makes it wider: its own, or as wide as its content. `whole`: its parent's inner width. */
function ownWidth(n: TestInstance, whole: number): number {
  const s = styleOf(n);
  const content = (): number => {
    if (isText(n)) return textSize(n, whole).width;
    const inside = views(n).filter((c) => !isAbsolute(c));
    const widths = inside.map((c) => ownWidth(c, whole) + both(styleOf(c), 'margin', 'x'));
    const row = s.flexDirection === 'row';
    const sum = row ? widths.reduce((a, b) => a + b, Number(s.gap ?? s.columnGap ?? 0) * Math.max(0, inside.length - 1)) : Math.max(0, ...widths);
    return Math.min(sum + both(s, 'padding', 'x'), whole);
  };
  return clamp(points(s.width, whole) ?? content(), s.minWidth, s.maxWidth, whole);
}
/** A view's height at a set width, when its parent does not set it. */
function ownHeight(n: TestInstance, width: number): number {
  const s = styleOf(n);
  const content = () => (isText(n) ? textSize(n, width).height : arrange(n, width, null).height);
  return clamp(points(s.height, NaN) ?? content(), s.minHeight, s.maxHeight, NaN);
}

const factor = (s: Style, what: 'grow' | 'shrink') =>
  s.flex !== undefined ? 1 : Number((what === 'grow' ? s.flexGrow : s.flexShrink) ?? 0);

/** Lengths along the main axis that fill `room`: those with `flex` take or give what is left over. */
function fill(items: { style: Style; size: number; margin: number }[], room: number, gap: number): number[] {
  const left = room - items.reduce((sum, { size, margin }) => sum + size + margin, gap * Math.max(0, items.length - 1));
  const weights = items.map(({ style, size }) => (left > 0 ? factor(style, 'grow') : factor(style, 'shrink') * size));
  const total = weights.reduce((a, b) => a + b, 0);
  return items.map(({ size }, i) => size + (total > 0 ? (left * weights[i]) / total : 0));
}

/** Where the first of the parts starts, and the room between two of them. */
function spread(how: Style['justifyContent'], left: number, count: number, gap: number): [number, number] {
  if (how === undefined || how === 'flex-start') return [0, gap];
  if (how === 'center') return [left / 2, gap];
  if (how === 'space-between') return [0, gap + (count > 1 ? Math.max(0, left) / (count - 1) : 0)];
  throw new Error(`cannot measure justifyContent ${how}`);
}
/** Offset of a part across the main axis. */
function across(how: string, left: number): number {
  if (how === 'stretch' || how === 'flex-start' || how === 'baseline') return 0;
  if (how === 'center') return left / 2;
  if (how === 'flex-end') return left;
  throw new Error(`cannot measure alignItems ${how}`);
}

/** The frames of a view's parts inside it, and the height they need. `height` is null when they decide it. */
function arrange(n: TestInstance, width: number, height: number | null): { height: number; parts: [TestInstance, Frame][] } {
  const s = styleOf(n);
  const [padLeft, padTop, padY] = [edge(s, 'padding', 'Left'), edge(s, 'padding', 'Top'), both(s, 'padding', 'y')];
  const room = width - both(s, 'padding', 'x');
  const flow = views(n).filter((c) => !isAbsolute(c));
  const parts: [TestInstance, Frame][] = [];
  const alignOf = (c: TestInstance) => String(styleOf(c).alignSelf ?? s.alignItems ?? 'stretch');
  let used = 0;

  if (s.flexDirection === 'row') {
    const gap = Number(s.columnGap ?? s.gap ?? 0);
    const items = flow.map((c) => {
      const style = styleOf(c);
      return { c, style, size: style.flex !== undefined ? 0 : ownWidth(c, room), margin: both(style, 'margin', 'x') };
    });
    const lines: (typeof items)[] = [[]];
    for (const item of items) {
      const line = lines[lines.length - 1];
      const before = line.reduce((sum, { size, margin }) => sum + size + margin + gap, 0);
      if (s.flexWrap === 'wrap' && line.length > 0 && before + item.size + item.margin > room + 1e-6) lines.push([item]);
      else line.push(item);
    }
    for (const line of lines) {
      const widths = fill(line, room, gap).map((w, i) => clamp(w, line[i].style.minWidth, line[i].style.maxWidth, room));
      // Yoga would share the difference out among the others.
      if (line.length > 1 && line.some(({ style }, i) => factor(style, 'grow') && widths[i] === style.maxWidth)) {
        throw new Error('cannot measure a row in which one of several parts reaches its maxWidth');
      }
      const heights = line.map(({ c }, i) => ownHeight(c, widths[i]));
      const deep = lines.length === 1 && height !== null ? height - padY : Math.max(0, ...line.map(({ style }, i) => heights[i] + both(style, 'margin', 'y')));
      const taken = line.reduce((sum, { margin }, i) => sum + widths[i] + margin, gap * Math.max(0, line.length - 1));
      const [start, between] = spread(s.justifyContent, room - taken, line.length, gap);
      let x = padLeft + start;
      line.forEach(({ c, style, margin }, i) => {
        const my = both(style, 'margin', 'y');
        const how = alignOf(c);
        const h = how === 'stretch' && style.height === undefined ? clamp(deep - my, style.minHeight, style.maxHeight, NaN) : heights[i];
        const top = padTop + used + edge(style, 'margin', 'Top') + across(how, deep - h - my);
        parts.push([c, { left: x + edge(style, 'margin', 'Left'), top, width: widths[i], height: h }]);
        x += widths[i] + margin + between;
      });
      used += deep;
    }
  } else {
    if (s.flexWrap !== undefined) throw new Error('cannot measure a column that wraps');
    const gap = Number(s.rowGap ?? s.gap ?? 0);
    const items = flow.map((c) => {
      const style = styleOf(c);
      const mx = both(style, 'margin', 'x');
      const stretched = alignOf(c) === 'stretch' && style.width === undefined;
      const w = stretched ? clamp(room - mx, style.minWidth, style.maxWidth, room) : Math.min(ownWidth(c, room), Math.max(room - mx, points(style.width, room) ?? 0));
      const flexed = style.flex !== undefined && height !== null;
      return { c, style, w, mx, size: flexed ? 0 : ownHeight(c, w), margin: both(style, 'margin', 'y') };
    });
    const heights = height === null ? items.map(({ size }) => size) : fill(items, height - padY, gap);
    const taken = items.reduce((sum, { margin }, i) => sum + heights[i] + margin, gap * Math.max(0, items.length - 1));
    const [start, between] = spread(s.justifyContent, height === null ? 0 : height - padY - taken, items.length, gap);
    let y = padTop + start;
    items.forEach(({ c, style, w, mx, margin }, i) => {
      const left = padLeft + edge(style, 'margin', 'Left') + across(alignOf(c), room - w - mx);
      parts.push([c, { left, top: y + edge(style, 'margin', 'Top'), width: w, height: heights[i] }]);
      y += heights[i] + margin + between;
    });
    used = taken;
  }
  return { height: used + padY, parts };
}

/** A view placed absolutely in a parent; the parent's padding does not count. */
function absolute(n: TestInstance, parent: { width: number; height: number }): Frame {
  const s = styleOf(n);
  const [left, right] = [points(s.left, parent.width), points(s.right, parent.width)];
  const [top, bottom] = [points(s.top, parent.height), points(s.bottom, parent.height)];
  const mx = both(s, 'margin', 'x');
  const width = points(s.width, parent.width) ?? (left !== undefined && right !== undefined ? parent.width - left - right - mx : ownWidth(n, parent.width));
  const height = points(s.height, parent.height) ?? (top !== undefined && bottom !== undefined ? parent.height - top - bottom - both(s, 'margin', 'y') : ownHeight(n, width));
  return {
    left: left ?? (right === undefined ? 0 : parent.width - right - width),
    top: top ?? (bottom === undefined ? 0 : parent.height - bottom - height),
    width,
    height,
  };
}

/** The frame of every view under `root` (as `render` returns it), from the window's top left corner. */
export function layoutOf(root: TestInstance): Map<TestInstance, Frame> {
  const { width, height } = Dimensions.get('window');
  const frames = new Map<TestInstance, Frame>();
  const place = (n: TestInstance, at: Frame) => {
    const { top } = styleOf(n);
    // `top` on a view in the flow moves it and nothing else.
    const own = !isAbsolute(n) && typeof top === 'number' ? { ...at, top: at.top + top } : at;
    frames.set(n, own);
    if (isText(n)) return;
    const { flow, box } = stickyHeaders.has(n) ? inSticky(n, own) : { flow: arrange(n, own.width, own.height).parts, box: own };
    for (const [c, f] of flow) place(c, { ...f, left: own.left + f.left, top: own.top + f.top });
    for (const c of views(n).filter(isAbsolute)) {
      const f = absolute(c, box);
      place(c, { ...f, left: box.left + f.left, top: box.top + f.top });
    }
  };
  for (const n of views(root)) place(n, { left: 0, top: 0, width, height });
  return frames;
}

/**
 * React Native puts a pinned header in a wrapper that takes over its style, padding
 * included. The header fills the wrapper's inside, so what is absolute in it does too.
 */
function inSticky(n: TestInstance, own: Frame): { flow: [TestInstance, Frame][]; box: Frame } {
  const s = styleOf(n);
  const [left, top] = [edge(s, 'padding', 'Left'), edge(s, 'padding', 'Top')];
  const box = {
    left: own.left + left,
    top: own.top + top,
    width: own.width - both(s, 'padding', 'x'),
    height: own.height - both(s, 'padding', 'y'),
  };
  return { flow: arrange(n, own.width, own.height).parts, box };
}

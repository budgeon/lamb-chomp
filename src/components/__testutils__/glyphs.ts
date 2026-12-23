/**
 * Reads drawn text and panels back from rendered views, by the names of the picture
 * files. Works on any screen, so tests can compare the same strings as before.
 */
import { StyleSheet } from 'react-native';
import type { TextStyle } from 'react-native';
import type { TestInstance } from 'test-renderer';

import { PANEL_VARIANTS } from '../../play/uiArt';
import type { PanelVariant, UiPart } from '../../play/uiArt';

const style = (n: TestInstance): TextStyle => StyleSheet.flatten(n.props.style) ?? {};
const views = (n: TestInstance) => n.children.filter((c): c is TestInstance => typeof c !== 'string');

/** The picture of `assets/ui` a view shows, or null: another picture or no picture. */
export function uiPart(n: TestInstance): UiPart | null {
  const [source] = [n.props.source].flat() as ({ testUri?: string } | undefined)[];
  return (/assets\/ui\/(.+)\.png$/.exec(source?.testUri ?? '')?.[1] as UiPart | undefined) ?? null;
}

const glyph = (part: UiPart | null): string => {
  if (part?.startsWith('star-on-')) return '★';
  if (part?.startsWith('star-off-')) return '☆';
  return part === 'icon-tick' ? '✓' : '';
};

/** All text at or under a view, in order, with drawn stars and ticks as `★ ☆ ✓`. */
export function textOf(n: TestInstance | string): string {
  return typeof n === 'string' ? n : glyph(uiPart(n)) + n.children.map(textOf).join('');
}

/** The variant of a `Panel`'s outermost view, or null for any other view. */
export function panelVariant(n: TestInstance): PanelVariant | null {
  const names = views(n).flatMap(views).map(uiPart);
  return PANEL_VARIANTS.find((variant) => names.includes(`${variant}-tl`)) ?? null;
}

export interface PanelBehind {
  variant: PanelVariant;
  /** The `Panel`'s outermost view. */
  panel: TestInstance;
  /** The view the panel fills: its `style` has the size. */
  box: TestInstance;
  /** Padding and margins between each edge of the box and the text, added up. Compare with `PANEL_SAFE`. */
  inset: { left: number; top: number; right: number; bottom: number };
}

type Side = 'Left' | 'Top' | 'Right' | 'Bottom';
const number = (...values: unknown[]) => Number(values.find((v) => typeof v === 'number') ?? 0);
function room(s: TextStyle, kind: 'padding' | 'margin', side: Side): number {
  const axis = side === 'Left' || side === 'Right' ? 'Horizontal' : 'Vertical';
  return number(s[`${kind}${side}`], s[`${kind}${axis}`], s[kind]);
}

/** The nearest panel drawn behind a view: a `Panel` beside it or beside one of the views around it. */
export function panelBehind(n: TestInstance): PanelBehind {
  const inset = { left: 0, top: 0, right: 0, bottom: 0 };
  const add = (from: TestInstance, kind: 'padding' | 'margin') => {
    const s = style(from);
    inset.left += room(s, kind, 'Left');
    inset.top += room(s, kind, 'Top');
    inset.right += room(s, kind, 'Right');
    inset.bottom += room(s, kind, 'Bottom');
  };
  for (let at = n; at.parent; at = at.parent) {
    const box = at.parent;
    add(at, 'margin');
    add(box, 'padding');
    // Only what comes before a view is drawn behind it.
    const panel = views(box).slice(0, views(box).indexOf(at)).findLast((c) => panelVariant(c) !== null);
    if (panel) return { variant: panelVariant(panel)!, panel, box, inset };
  }
  throw new Error(`no panel behind "${textOf(n)}"`);
}

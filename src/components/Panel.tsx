import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';

import { BODY_INSET, CORNERS, HAS_SHADOW, PANEL_BODY, PANEL_FAMILY, PANEL_MARGIN, PANEL_SHADOW, UI_PARTS, panelProblem } from '../play/uiArt';
import type { Corner, PanelVariant } from '../play/uiArt';
import { UI_IMAGES } from '../theme/uiImages';
import { DECORATION } from './Drawing';
import { Picture } from './Picture';
import { warnOfSize } from './sizeWarning';

/** How a pressed panel and the text on it are drawn: 2 pt lower. Layout and touch area stay. */
export const PRESSED_STYLE = { transform: [{ translateY: 2 }] };

interface Props {
  variant: PanelVariant;
  /** Drawn lower and without its shadow. Give the text on it `PRESSED_STYLE` too. */
  pressed?: boolean;
}

/**
 * A drawn panel that fills its parent, up to the size its pictures reach: `columns.ts`
 * keeps the parents below that, and a development build warns of one that is not. Put it
 * first in the parent, before the content, and leave the parent's overflow visible: the
 * ink and shadow reach a few points outside.
 *
 * Four windows of half the width and height, each onto the picture of its own
 * corner: `panelWindows` without measuring. Pictures are cut, never stretched.
 *
 * A window reaches `LAP` past the middle, under the next one. Yoga rounds a view's
 * position and its size to pixels apart, so in a parent that does not start on a whole
 * pixel (a tile in the field list) two halves could be drawn one pixel short of each
 * other. Both pictures have the same line there, so the lap itself is not seen.
 *
 * Behind them is the body, a plain view in the paper's colour (`PANEL_BODY`): pictures
 * are decoded apart from the first drawing, and text must never stand without its panel.
 */
export const Panel = memo(function Panel({ variant, pressed = false }: Props) {
  return (
    <View {...DECORATION} style={[styles.panel, pressed && PRESSED_STYLE]} onLayout={__DEV__ ? checkSize(variant) : undefined}>
      {HAS_SHADOW[variant] && !pressed ? (
        <View style={[styles.shadow, { borderRadius: PANEL_FAMILY[variant].radius }]} />
      ) : null}
      <View style={[styles.body, { borderRadius: PANEL_FAMILY[variant].radius - BODY_INSET, backgroundColor: PANEL_BODY[variant] }]} />
      {CORNERS.map((corner) => {
        const part = `${variant}-${corner}` as const;
        const { width, height } = UI_PARTS[part];
        return (
          <View key={corner} style={[styles.window, WINDOW[corner]]}>
            <Picture {...DECORATION} source={UI_IMAGES[part]} style={[styles.picture, PICTURE_AT[corner], { width, height }]} />
          </View>
        );
      })}
    </View>
  );
});

/** Development only. The view reaches `PANEL_MARGIN` outside the panel. */
const checkSize = (variant: PanelVariant) => (e: LayoutChangeEvent) => {
  const { width, height } = e.nativeEvent.layout;
  warnOfSize(variant, panelProblem(variant, width - 2 * PANEL_MARGIN, height - 2 * PANEL_MARGIN, 0.5));
};

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    left: -PANEL_MARGIN,
    top: -PANEL_MARGIN,
    right: -PANEL_MARGIN,
    bottom: -PANEL_MARGIN,
    pointerEvents: 'none',
  },
  shadow: {
    position: 'absolute',
    left: PANEL_MARGIN + PANEL_SHADOW.left,
    top: PANEL_MARGIN + PANEL_SHADOW.top,
    right: PANEL_MARGIN + PANEL_SHADOW.right,
    bottom: PANEL_MARGIN + PANEL_SHADOW.bottom,
    backgroundColor: PANEL_SHADOW.colour,
  },
  body: {
    position: 'absolute',
    left: PANEL_MARGIN + BODY_INSET,
    top: PANEL_MARGIN + BODY_INSET,
    right: PANEL_MARGIN + BODY_INSET,
    bottom: PANEL_MARGIN + BODY_INSET,
  },
  window: { position: 'absolute', overflow: 'hidden' },
  picture: { position: 'absolute' },
});

/** Points a window reaches past the middle: at least a pixel at every scale. */
const LAP = 1;
/** The later window is drawn over the lap of the earlier one. */
const WINDOW = StyleSheet.create<Record<Corner, object>>({
  tl: { left: 0, top: 0, right: '50%', bottom: '50%', marginRight: -LAP, marginBottom: -LAP },
  tr: { left: '50%', top: 0, right: 0, bottom: '50%', marginBottom: -LAP },
  bl: { left: 0, top: '50%', right: '50%', bottom: 0, marginRight: -LAP },
  br: { left: '50%', top: '50%', right: 0, bottom: 0 },
});
const PICTURE_AT = StyleSheet.create<Record<Corner, object>>({
  tl: { left: 0, top: 0 },
  tr: { right: 0, top: 0 },
  bl: { left: 0, bottom: 0 },
  br: { right: 0, bottom: 0 },
});

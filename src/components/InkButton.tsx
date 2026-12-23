import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { PressableProps, StyleProp, ViewStyle } from 'react-native';

import { FIELD_TEXT } from '../play/textLayout';
import { PANEL_SAFE } from '../play/uiArt';
import type { PanelVariant } from '../play/uiArt';
import { panelInk } from '../theme/palette';
import { Icon } from './GlyphText';
import type { IconName } from './GlyphText';
import { InkText } from './InkText';
import { PRESSED_STYLE, Panel } from './Panel';

interface Props extends Omit<PressableProps, 'style' | 'children'> {
  /** `cream`, or `dull` while disabled, unless given. */
  variant?: PanelVariant;
  /** The text on the button, one line. */
  text?: string;
  /** Font size of `text` at the default text size: 24 unless given. */
  size?: number;
  /** Drawn before `text`. */
  icon?: IconName;
  /** The button's box: at least 44 pt high, as wide as its content or parent. Set `height` and the like here. */
  style?: StyleProp<ViewStyle>;
  /** For `children`: the view round the content, a centred row with a 7 pt gap unless changed. */
  contentStyle?: StyleProp<ViewStyle>;
  /** Content of its own instead of `text` and `icon`. Colour its text with `panelInk(variant)`. */
  children?: ReactNode;
}

/**
 * A drawn button, tab or tile: a `Pressable` with a panel behind its content. While
 * pressed the panel and content are drawn 2 pt lower, at once and without the shadow;
 * the box, and so the layout and touch area, stays. Every other prop, accessibility
 * included, goes to the `Pressable` as it is. A disabled button is solid, never see-through.
 */
export function InkButton({ variant, text, size = FIELD_TEXT.controls, icon, style, contentStyle, children, ...rest }: Props) {
  const panel = variant ?? (rest.disabled ? 'dull' : 'cream');
  const colour = panelInk(panel);
  return (
    <Pressable accessibilityRole="button" {...rest} style={[styles.button, { paddingHorizontal: PANEL_SAFE[panel].x }, style]}>
      {({ pressed }) => (
        <>
          <Panel variant={panel} pressed={pressed} />
          <View style={[styles.content, contentStyle, pressed && PRESSED_STYLE]}>
            {children ?? (
              <>
                {icon ? <Icon name={icon} tint={colour} /> : null}
                <InkText font="brush" size={size} color={colour} numberOfLines={1}>
                  {text}
                </InkText>
              </>
            )}
          </View>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  content: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
});

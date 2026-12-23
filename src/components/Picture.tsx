import { Image, StyleSheet } from 'react-native';
import type { ImageProps } from 'react-native';

/**
 * Every picture in the app: an `Image` that is never masked. Give it its size in `style`.
 * It does not fade in on Android, so a grazed tile never blinks.
 *
 * React Native gives every `Image` `overflow: 'hidden'`, and on iOS that puts a mask over
 * the picture, which the system draws apart, for each picture in every frame. The field
 * list shows hundreds at once, and with the masks it scrolled at a third of the speed.
 * Without them nothing looks different: iOS draws a picture inside its own box anyway.
 *
 * Never use `Image` itself, not even once: React Native uses its views again, and a view
 * that had a mask keeps it, at its old size, and cuts off the next picture shown in it.
 */
export function Picture({ style, ...rest }: ImageProps) {
  return <Image fadeDuration={0} resizeMode="stretch" {...rest} style={[style, styles.unmasked]} />;
}

const styles = StyleSheet.create({ unmasked: { overflow: 'visible' } });

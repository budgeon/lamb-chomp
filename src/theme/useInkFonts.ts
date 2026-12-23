import { useFonts } from 'expo-font';
import { useEffect, useState } from 'react';

import { INK_FAMILY } from './inkFamily';

/** The files, with their licences beside them in `assets/fonts/`. */
const FONT_FILES = {
  [INK_FAMILY.brush]: require('../../assets/fonts/CaveatBrush-Regular.ttf'),
  [INK_FAMILY.hand]: require('../../assets/fonts/Kalam-Bold.ttf'),
};

/** How long the app waits for the fonts before it opens in the system font. */
export const FONT_WAIT_MS = 1000;

/** `pending`: draw no text yet. `ink`: both fonts are ready. `system`: use the system font. */
export type InkFonts = 'pending' | 'ink' | 'system';

/**
 * Loads both fonts and settles once per launch: `ink` when both are ready,
 * `system` after an error or `FONT_WAIT_MS` without an answer. Later answers are
 * ignored, so text never changes font while the player is looking at it.
 */
export function useInkFonts(): InkFonts {
  const [loaded, error] = useFonts(FONT_FILES);
  const [settled, setSettled] = useState<InkFonts>('pending');

  // Settled while rendering, so the first text is already in its final font.
  if (settled === 'pending' && (loaded || error)) setSettled(loaded ? 'ink' : 'system');

  useEffect(() => {
    if (settled !== 'pending') return;
    const timer = setTimeout(() => setSettled('system'), FONT_WAIT_MS);
    return () => clearTimeout(timer);
  }, [settled]);

  return settled;
}

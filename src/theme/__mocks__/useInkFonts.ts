/**
 * Jest stand-in for `../useInkFonts` (enable with `jest.mock` of that module next
 * to the test): the fonts are ready on the first render, so App draws its screens
 * straight away.
 *
 * A suite that wants the real hook must replace `expo-font` with a factory, as
 * `useInkFonts.test.tsx` does: the real package imports `expo-asset`, which npm
 * keeps inside `expo` where Metro finds it and Jest does not.
 */
import type { InkFonts } from '../useInkFonts';

export const useInkFonts = (): InkFonts => 'ink';

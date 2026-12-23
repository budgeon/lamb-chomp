import { createContext } from 'react';

import type { InkFonts } from './useInkFonts';

/**
 * The font every `InkText` uses, set once by App when `useInkFonts` has settled.
 * No text is drawn while it is `pending`, so that is not a value here. The default
 * lets a component be tested without a provider.
 */
export const InkFontContext = createContext<Exclude<InkFonts, 'pending'>>('ink');

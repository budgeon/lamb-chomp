/// <reference types="jest" />
/**
 * Headings when the fonts did not load (art run 4: AC2, AC8): the title row still fits.
 * With the fonts, `titleRow.test.ts` and `topBarContrast.test.ts` measure them.
 */
import type { ComponentProps } from 'react';
import { NARROW, PRO_MAX, SE, SIDE } from '../../play/__testutils__/fieldRows';
import { FIELD_BUTTON, FIELD_TEXT, TEXT_LIMIT, textScale, titleSize } from '../../play/textLayout';
import { InkFontContext } from '../../theme/inkFontContext';
import { render, styleOf, texts, unmount } from '../__testutils__/render';
import { Heading } from '../Heading';

afterEach(unmount);

/** Widths in the bold system font, in em, measured on an iPhone SE simulator (iOS 26.5). */
const SYSTEM_WIDTH = { title: 6.13, button: 4.63 };

function sizeOf(name: ComponentProps<typeof Heading>['name'], fonts: 'ink' | 'system', width = 375): number {
  const root = render(
    <InkFontContext.Provider value={fonts}>
      <Heading name={name} />
    </InkFontContext.Provider>,
    { width },
  );
  return Number(styleOf(texts(root)[0]).fontSize);
}

it.each([SE, PRO_MAX, NARROW])('in the system font the title and "Field 100" fit one row at every text size: $name', ({ width }) => {
  const button = SYSTEM_WIDTH.button * FIELD_TEXT.fieldButton * textScale(width, TEXT_LIMIT) + FIELD_BUTTON.gap + 2 * FIELD_BUTTON.padding;
  const row = SYSTEM_WIDTH.title * sizeOf('title', 'system', width) + 12 + button;
  expect(row).toBeLessThanOrEqual(width - 2 * SIDE);
});

it.each(['title', 'fields', 'shop', 'cleared'] as const)('%s is smaller in the wider system font, so it stays on its swash', (name) => {
  expect(sizeOf(name, 'system')).toBeCloseTo(sizeOf(name, 'ink') * 0.68, 6);
  if (name === 'title') expect(sizeOf(name, 'ink')).toBe(titleSize(375));
});

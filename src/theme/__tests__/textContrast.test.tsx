/// <reference types="jest" />
/**
 * Text of the cleared card (art run 4: AC10, AC11): every text stands on a drawn
 * panel, in that panel's text colour and inside its `PANEL_SAFE`. `panelContrast.test.ts`
 * measures the exported pictures: there every pixel is at least 4.5:1 and none is
 * outline. The heading on its swash is measured in `topBarContrast.test.ts`, text on
 * the field page in `pageContrast.test.ts`.
 */
import type { TestInstance } from 'test-renderer';

import { panelBehind, textOf } from '../../components/__testutils__/glyphs';
import { byTestID, render, styleOf, texts, unmount } from '../../components/__testutils__/render';
import { ClearedCard } from '../../components/ClearedCard';
import type { ClearOutcome } from '../../play/progress';
import { TEXT_SIZES } from '../../play/__testutils__/fieldRows';
import { textScale } from '../../play/textLayout';
import { PANEL_SAFE } from '../../play/uiArt';
import { FONTS } from '../__testutils__/font';
import { INK_FAMILY } from '../inkFamily';
import { panelInk } from '../palette';

const OUTCOME: ClearOutcome = {
  stars: 2,
  badge: true,
  moves: 7,
  coins: 25,
  firstClear: true,
  newBest: true,
  best: { stars: 2, badge: true, bestMoves: 7 },
};

afterEach(unmount);

/** Room between the text and each edge of its panel. In a box with a set height the text is centred: from its ink. */
function roomOf(text: TestInstance, k: number) {
  const { box, inset } = panelBehind(text);
  const { height } = styleOf(box);
  if (typeof height !== 'number') return inset;
  const s = styleOf(text);
  const font = s.fontFamily === INK_FAMILY.hand ? FONTS.hand : FONTS.brush;
  const size = Number(s.fontSize) * k;
  const ink = font.ink(textOf(text), size)!;
  const baseline = (inset.top + height - inset.bottom - font.natural * size) / 2 + font.ascent * size;
  return { ...inset, top: baseline - ink.top, bottom: height - baseline + ink.bottom };
}

// The stars are pictures now, so there is one text less than before.
describe.each([
  ['with a next field', () => {}, 7],
  ['on the last field', undefined, 6],
] as const)('the cleared card %s', (_name, onNext, count) => {
  it.each([320, 375].flatMap((width) => TEXT_SIZES.map((size) => ({ width, size }))))(
    'every text has its panel\'s ink and room: $width pt, text size $size',
    ({ width, size }) => {
      const card = byTestID(
        render(<ClearedCard outcome={OUTCOME} par={7} onNext={onNext} onOpenFields={() => {}} />, { width, fontScale: size }),
        'cleared-card',
      );
      for (const n of [card, ...card.queryAll(() => true)]) expect(styleOf(n).opacity ?? 1).toBe(1);
      const all = texts(card);
      expect(all).toHaveLength(count);
      const wrong = all
        .map((n) => {
          const { variant } = panelBehind(n);
          const { left, top, right, bottom } = roomOf(n, textScale(width, size));
          const safe = PANEL_SAFE[variant];
          return {
            text: textOf(n),
            variant,
            ink: styleOf(n).color === panelInk(variant),
            inside: Math.min(left, right) >= safe.x && Math.min(top, bottom) >= safe.y,
          };
        })
        .filter(({ ink, inside }) => !ink || !inside);
      expect(wrong).toEqual([]);
    },
  );
});

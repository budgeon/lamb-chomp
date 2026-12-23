/// <reference types="jest" />
/**
 * The hint and the fail message at every text size (art run 4, AC6, AC7), measured
 * with the shipped fonts: no cell is smaller than before the Ink and wash lettering.
 *
 * What it cannot model: iOS's kerning. The closest case, field 75 on an iPhone SE at
 * XXXL, is looked at on the device.
 */
import { LEVELS } from '../../game';
import { FENCE_REACH } from '../../play/fenceArt';
import { cellSize } from '../../play/layout';
import { FAILED_TITLE, HINT_DROP, HINT_MIN, HINT_TEXT, TIGHT_LINE_ROOM, textScale } from '../../play/textLayout';
import { GAP, NARROW, PRO_MAX, SE, SIDE, TEXT_SIZES, paddock, paddockBetween, pixelsUp } from '../../play/__testutils__/fieldRows';
import type { Phone } from '../../play/__testutils__/fieldRows';
import { FONTS } from '../__testutils__/font';

const HINTS = LEVELS.flatMap(({ hint }, i) => (hint === undefined ? [] : [{ field: i + 1, hint }]));

/** Lines of the hint on each field, 0 without one, and of the fail message with its title. */
interface Lines {
  hints: readonly number[];
  failed: number;
}

/** How many lines each text took before, one digit for every hint in field order. */
const byField = (digits: string, failed: number): Lines => {
  expect(digits).toHaveLength(HINTS.length);
  const hints = LEVELS.map(() => 0);
  HINTS.forEach(({ field }, i) => (hints[field - 1] = Number(digits[i])));
  return { hints, failed };
};

/**
 * The screen before art run 4 (35370e6), by text size: counted once with CoreText and
 * the system font at 15 pt in a line of 20.
 */
const BEFORE: Record<string, readonly [hints: string, failed: number][]> = {
  [SE.name]: [
    ['2112211112112112122221121212', 2],
    ['2112211122112212122221221222', 2],
    ['2112211122112212122221222222', 2],
    ['2212221122112212122221222222', 2],
    ['3212221122112212122221222222', 2],
    ['3222221122123212222221222222', 2],
    ['3222222123223212222221232222', 2],
    ['4223322223223223233332333323', 3],
    ['4323332234224323333342343333', 3],
    ['5334433335235324344453344444', 3],
    ['7335443345346435355553454544', 4],
    ['7445544357346435356563565555', 5],
  ],
  [PRO_MAX.name]: [
    ['2111111112112111111121121211', 2],
    ['2112111112112111112121121211', 2],
    ['2112111112112112122221121212', 2],
    ['2112211112112112122221121212', 2],
    ['2112211122112212122221222222', 2],
    ['2212221122112212122221222222', 2],
    ['2212221122112212122221222222', 2],
    ['3222222223223222222232232322', 2],
    ['4223322223223223233332333323', 3],
    ['5323332234224323333342343433', 3],
    ['5334432335235324344453343444', 3],
    ['6335443345346435345553454544', 4],
  ],
};

/** The paddock before: single lines of the system font are 1.1934 em high, and the title row was at least 44. */
function paddockBefore(phone: Phone, size: number, lines: number): number {
  const line = (points: number) => pixelsUp(points * 1.1934 * size, phone.scale);
  const header = Math.max(44, line(32)) + line(24) + line(13);
  return paddockBetween(phone, header, Math.max(40, pixelsUp(lines * 20 * size, phone.scale))).height;
}

/** Heights now, in the real fonts. */
function hintHeight(phone: Phone, size: number, hint: string): number {
  const k = textScale(phone.width, size);
  const lines = FONTS.hand.wrap(hint, HINT_TEXT.size * k, phone.width - 2 * SIDE).length;
  return Math.max(HINT_MIN, pixelsUp(lines * HINT_TEXT.line * k, phone.scale));
}

function failedHeight(phone: Phone, size: number): number {
  const k = textScale(phone.width, size);
  const room = phone.width - 2 * SIDE;
  const title = FONTS.brush.wrap('Flowers trampled', FAILED_TITLE.size * k, room).length * FAILED_TITLE.line;
  const text = FONTS.hand.wrap('Undo that run or restart the field.', HINT_TEXT.size * k, room).length * HINT_TEXT.line;
  return Math.max(HINT_MIN, pixelsUp((title + text) * k, phone.scale));
}

describe.each([SE, PRO_MAX])('$name', (phone) => {
  it('every hint takes at most two lines and 40 pt at the default size (AC7)', () => {
    expect(HINTS).toHaveLength(28);
    const room = phone.width - 2 * SIDE;
    const long = HINTS.filter(({ hint }) => {
      // A point narrower, for what the font reader does not know.
      const lines = FONTS.hand.wrap(hint, HINT_TEXT.size, room - 1).length;
      return lines > 2 || lines * HINT_TEXT.line > HINT_MIN;
    });
    expect(long).toEqual([]);
    expect(failedHeight(phone, 1)).toBe(HINT_MIN);
  });

  it.each(TEXT_SIZES.map((size, i) => ({ size, i })))('no cell is smaller than before at text size $size (AC6)', ({ size, i }) => {
    const before = byField(...BEFORE[phone.name][i]);
    const failedNow = failedHeight(phone, size);
    const smaller = LEVELS.flatMap(({ rows, hint }, f) => {
      const cell = (height: number) => cellSize(phone.width - 2 * SIDE, height, rows[0].length, rows.length);
      return [
        { state: 'playing', now: hintHeight(phone, size, hint ?? ''), then: before.hints[f] },
        { state: 'failed', now: failedNow, then: before.failed },
        { state: 'cleared', now: HINT_MIN, then: 0 },
      ].flatMap(({ state, now, then }) => {
        const cells = [cell(paddock(phone, size, now).height), cell(paddockBefore(phone, size, then))];
        return cells[0] >= cells[1] ? [] : [{ field: f + 1, state, cells }];
      });
    });
    expect(smaller).toEqual([]);
  });
});

/**
 * On each field with such a text: how far its highest ink is below the fence's lowest, and
 * its lowest ink above the buttons. A baseline stands on the font's descent from the
 * bottom of its line (measured on the SE).
 */
function clearances(phone: Phone, size: number, drop: number) {
  const k = textScale(phone.width, size);
  const room = phone.width - 2 * SIDE;
  const { hand, brush } = FONTS;
  const points = HINT_TEXT.size * k;
  return LEVELS.flatMap(({ rows, hint }, f) =>
    [
      { failed: false, text: hint },
      { failed: true, text: rows.some((row) => row.includes('f')) ? 'Undo that run or restart the field.' : undefined },
    ].flatMap(({ failed, text }) => {
      if (text === undefined) return [];
      const lines = hand.wrap(text, points, room);
      const words = pixelsUp((lines.length * HINT_TEXT.line + (failed ? FAILED_TITLE.line : 0)) * k, phone.scale);
      const area = Math.max(HINT_MIN, words);
      const { top, height } = paddock(phone, size, area);
      const cell = cellSize(room, height, rows[0].length, rows.length);
      const fence = top + (height + rows.length * cell) / 2 + FENCE_REACH.end;
      const from = top + height + GAP + (area - words) / 2 + drop * k;
      const title = FAILED_TITLE.size * k;
      const first = failed
        ? from + FAILED_TITLE.line * k + brush.descent * title - brush.ink('Flowers trampled', title)!.top
        : from + HINT_TEXT.line * k + hand.descent * points - hand.ink(lines[0], points)!.top;
      const last = from + words + hand.descent * points - hand.ink(lines.at(-1)!, points)!.bottom;
      return [{ field: f + 1, failed, fence: first - fence, buttons: top + height + GAP + area + GAP - last }];
    }),
  );
}

describe.each([SE, PRO_MAX, NARROW])('$name: the hint and the fail message', (phone) => {
  it.each(TEXT_SIZES)('stand clear of the fence and the buttons at text size %d (AC9)', (size) => {
    const all = clearances(phone, size, HINT_DROP);
    expect(all.length).toBeGreaterThan(HINTS.length);
    expect(all.filter(({ fence, buttons }) => fence < 0 || buttons < 6)).toEqual([]);
  });
});

it('without the drop, the hint of field 4 would touch the fence on the SE at XXXL, as seen there', () => {
  expect(clearances(SE, 1.353, 0).filter(({ fence }) => fence < 0).map(({ field }) => field)).toContain(4);
});

it('the room above tight lines holds the ink that leaves them', () => {
  for (const size of TEXT_SIZES) {
    const k = textScale(SE.width, size);
    for (const [font, text, { size: points, line }] of [
      [FONTS.hand, HINTS.map(({ hint }) => hint).join(' '), HINT_TEXT],
      [FONTS.brush, 'Flowers trampled', FAILED_TITLE],
    ] as const) {
      // The baseline stands on the font's descent from the bottom of its line.
      const above = font.ink(text, points * k)!.top - (line * k + font.descent * points * k);
      expect(above + 0.5).toBeLessThanOrEqual(TIGHT_LINE_ROOM);
    }
  }
});

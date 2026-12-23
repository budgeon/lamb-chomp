/** The field screen's rows, added up as its styles do. */
import { CONTROLS_ROW, TITLE_ROW, headerRows, textScale } from '../textLayout';

/** iOS's text sizes, as React Native multiplies them (`RCTUtils.mm`): XS to XXXL, then the five accessibility sizes. */
export const TEXT_SIZES = [0.823, 0.882, 0.941, 1, 1.118, 1.235, 1.353, 1.786, 2.143, 2.643, 3.143, 3.571];

export interface Phone {
  name: string;
  width: number;
  height: number;
  /** Safe areas. */
  top: number;
  bottom: number;
  scale: number;
}
export const SE: Phone = { name: 'iPhone SE', width: 375, height: 667, top: 20, bottom: 0, scale: 2 };
export const PRO_MAX: Phone = { name: 'Pro Max', width: 440, height: 956, top: 62, bottom: 34, scale: 3 };
export const NARROW: Phone = { name: '320 x 568', width: 320, height: 568, top: 20, bottom: 0, scale: 2 };

export const SIDE = 16;
export const GAP = 10;

/** Text heights are rounded up to whole pixels. */
export const pixelsUp = (points: number, scale: number) => Math.ceil(points * scale - 1e-6) / scale;

/** Top and height of the paddock between a header (title, numbers and star rows) and a hint area. */
export function paddockBetween(phone: Phone, header: number, hint: number): { top: number; height: number } {
  // Three gaps in and under the header; the star row is 6 pt closer to the numbers.
  const top = phone.top + 14 + header + 3 * GAP - 6;
  return { top, height: phone.height - phone.bottom - 16 - CONTROLS_ROW - GAP - hint - GAP - top };
}

/** The paddock at a text size, with a hint area `hint` points high. */
export function paddock(phone: Phone, fontScale: number, hint: number): { top: number; height: number } {
  const { numbers, stars } = headerRows(textScale(phone.width, fontScale), phone.scale);
  return paddockBetween(phone, TITLE_ROW + numbers + stars, hint);
}

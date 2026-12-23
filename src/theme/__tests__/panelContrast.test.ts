/// <reference types="jest" />
/**
 * Text and outlines of the drawn panels (art run 4: AC10, AC11, AC12), measured on
 * the exported pictures. A screen only has to prove that its text stands inside
 * `PANEL_SAFE` in the colour of `panelInk`; this proves the rest.
 *
 * The four pictures of a panel are measured whole. A panel of any size shows the part
 * of each that lies nearest to its corner (`panelWindows`), so its pixels are all in there.
 * Pressing moves panel and text together (`InkButton.test.tsx`), and a panel is
 * solid where text stands, so neither that nor the page or shadow behind it matters.
 */
import { join } from 'path';

import { LEVELS } from '../../game';
import { HORIZON_BELOW, PAGE_FILLS, pageLayout } from '../../play/pageArt';
import type { PagePart } from '../../play/pageArt';
import { CONTROLS_ROW, FIELD_BUTTON, FIELD_TEXT, HINT_MIN, TITLE_ROW } from '../../play/textLayout';
import { CORNERS, PANEL_FAMILY, PANEL_MARGIN, PANEL_SAFE, PANEL_VARIANTS, panelWindows } from '../../play/uiArt';
import type { Inset, PanelPart, PanelVariant } from '../../play/uiArt';
import { GAP, PRO_MAX, SE, SIDE, paddock } from '../../play/__testutils__/fieldRows';
import { contrastOf, deltaE, linear, luminance, luminanceOf } from '../__testutils__/colour';
import { compose, pictureLoader } from '../__testutils__/compose';
import type { FlatFill, LoadPicture, Rgba } from '../__testutils__/compose';
import { FONTS } from '../__testutils__/font';
import { palette, panelInk } from '../palette';

const ASSETS = join(__dirname, '../../../assets');
const load: LoadPicture<PanelPart> = pictureLoader(join(ASSETS, 'ui'));
const loadPage: LoadPicture<PagePart> = pictureLoader(join(ASSETS, 'page'));

const TEXT_FLOOR = 4.5;
const LINE_FLOOR = 3;
const SCALES = [1, 2, 3];
/** These may have a weaker outline: nothing happens when they are tapped (AC12). */
const INACTIVE: readonly PanelVariant[] = ['dull', 'tile-locked'];
/** The inner line of the row being tried on (`ui.py`). */
const RING = '#f0a91c';

const LINEAR = Array.from({ length: 256 }, (_, c) => linear(c));
const lum = ({ data }: Rgba, i: number) => luminanceOf([LINEAR[data[i]], LINEAR[data[i + 1]], LINEAR[data[i + 2]]]);
const hex = ({ data }: Rgba, i: number) => `#${[0, 1, 2].map((c) => data[i + c].toString(16).padStart(2, '0')).join('')}`;

/** Every colour a panel can have inside an inset, whatever its size, and whether it is solid there. */
function coloursInside(variant: PanelVariant, scale: number, { x, y }: Inset): { colours: Set<string>; solid: boolean } {
  const colours = new Set<string>();
  let solid = true;
  for (const corner of CORNERS) {
    const picture = load(`${variant}-${corner}`, scale);
    const { width, height, data } = picture;
    const [dx, dy] = [(PANEL_MARGIN + x) * scale, (PANEL_MARGIN + y) * scale];
    const [left, right] = corner[1] === 'l' ? [dx, width] : [0, width - dx];
    const [top, bottom] = corner[0] === 't' ? [dy, height] : [0, height - dy];
    for (let row = top; row < bottom; row++) {
      let last = -1;
      for (let i = 4 * (row * width + left); i < 4 * (row * width + right); i += 4) {
        if (data[i + 3] !== 255) solid = false;
        // Neighbours are mostly the same colour.
        const colour = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
        if (colour !== last) colours.add(hex(picture, i));
        last = colour;
      }
    }
  }
  return { colours, solid };
}

/** The lowest contrast of a text colour with any pixel inside an inset, at every screen scale. 1 where the page shows through. */
function lowest(variant: PanelVariant, text: string, inset: Inset = PANEL_SAFE[variant]): number {
  const ink = luminance(text);
  const ratios = SCALES.flatMap((scale) => {
    const { colours, solid } = coloursInside(variant, scale, inset);
    return solid ? [...colours].map((colour) => contrastOf(ink, luminance(colour))) : [1];
  });
  return Math.min(...ratios);
}

describe('text on a panel (AC10, AC11)', () => {
  it('has the darkest ink on every panel but the dull ones', () => {
    expect(PANEL_VARIANTS.filter((variant) => panelInk(variant) !== palette.pageInk)).toEqual(INACTIVE);
    for (const variant of INACTIVE) expect(panelInk(variant)).toBe(palette.dullInk);
  });

  // An outline is ink itself, about 1:1 with the text, so one pixel of it would fail this.
  it.each(PANEL_VARIANTS)('%s: at least 4.5:1 on every pixel, and none of the outline', (variant) => {
    expect(lowest(variant, panelInk(variant))).toBeGreaterThanOrEqual(TEXT_FLOOR);
  });

  it('the ring round the row being tried on is outside the room for text', () => {
    const nearest = (inset: Inset) => {
      const colours = SCALES.flatMap((scale) => [...coloursInside('row-trying', scale, inset).colours]);
      return Math.min(...colours.map((colour) => deltaE(colour, RING)));
    };
    expect(nearest(PANEL_SAFE['row-trying'])).toBeGreaterThan(40);
    expect(nearest({ x: 5, y: 5 })).toBeLessThan(5);
  });

  it('the softer ink on butter is caught', () => {
    expect(lowest('butter', palette.dullInk)).toBeLessThan(TEXT_FLOOR);
  });

  it.each(PANEL_VARIANTS)('%s: text right up to the edge is caught', (variant) => {
    expect(lowest(variant, panelInk(variant), { x: 0, y: 0 })).toBeLessThan(TEXT_FLOOR);
    // Not only because of the page round the corners: the line itself is no place for text.
    expect(lowest(variant, panelInk(variant), { x: PANEL_FAMILY[variant].radius, y: 1 })).toBeLessThan(TEXT_FLOOR);
  });
});

/** The luminance of the outline at every place along the four straight sides: its darkest pixel there, over `under`. */
function outline(variant: PanelVariant, scale: number, under: string): number[] {
  const { arm, radius } = PANEL_FAMILY[variant];
  const [w, h] = [2 * arm.width, 2 * arm.height];
  const reach = 5; // no other ink is this near to the edge
  const ground: FlatFill = { colour: under, left: -3, top: -3, width: w + 6, height: h + 6 };
  const strip = (left: number, top: number, width: number, height: number) =>
    compose({ left, top, width, height, scale }, [ground, ...panelWindows(variant, w, h, scale)], load);
  const found: number[] = [];
  for (const [picture, across] of [
    [strip(radius, -3, w - 2 * radius, reach + 3), true],
    [strip(radius, h - reach, w - 2 * radius, reach + 3), true],
    [strip(-3, radius, reach + 3, h - 2 * radius), false],
    [strip(w - reach, radius, reach + 3, h - 2 * radius), false],
  ] as const) {
    const { width, height } = picture;
    const [along, deep] = across ? [width, height] : [height, width];
    for (let a = 0; a < along; a++) {
      let dark = 1;
      for (let d = 0; d < deep; d++) dark = Math.min(dark, lum(picture, 4 * (across ? d * width + a : a * width + d)));
      found.push(dark);
    }
  }
  return found;
}
/** The weakest contrast of the outline, anywhere along the sides, with a colour beside it. */
const weakest = (variant: PanelVariant, colour: string) =>
  Math.min(...[2, 3].flatMap((scale) => outline(variant, scale, colour).map((dark) => contrastOf(dark, luminance(colour)))));

describe('outlines against the page (AC12)', () => {
  const ACTIVE = PANEL_VARIANTS.filter((variant) => !INACTIVE.includes(variant));

  it.each(ACTIVE)('%s: at least 3:1 all along its sides, on the flat green and on the darkest flat of the field page', (variant) => {
    expect(weakest(variant, palette.paperGreen)).toBeGreaterThanOrEqual(LINE_FLOOR);
    expect(weakest(variant, PAGE_FILLS.ground)).toBeGreaterThanOrEqual(LINE_FLOOR);
  });

  it('the faint outline of a locked tile is caught', () => {
    expect(weakest('tile-locked', PAGE_FILLS.ground)).toBeLessThan(LINE_FLOOR);
  });

  it.each([SE, PRO_MAX])('the buttons on the field page: $name', (phone) => {
    const { width, height, bottom, scale } = phone;
    const items = pageLayout(phone, paddock(phone, 1, HINT_MIN).top + HORIZON_BELOW, scale).map((item) =>
      'part' in item ? item : { ...item, colour: PAGE_FILLS[item.fill] },
    );
    const field = Math.ceil(FONTS.brush.width(`Field ${LEVELS.length}›`, FIELD_TEXT.fieldButton) + FIELD_BUTTON.gap + 2 * FIELD_BUTTON.padding);
    const half = (width - 2 * SIDE - GAP) / 2;
    const controls = height - bottom - 16 - CONTROLS_ROW;
    const buttons = [
      { name: 'Field N', left: width - SIDE - field, top: phone.top + 14, w: field, h: TITLE_ROW },
      { name: 'Undo', left: SIDE, top: controls, w: half, h: CONTROLS_ROW },
      { name: 'Restart', left: SIDE + half + GAP, top: controls, w: half, h: CONTROLS_ROW },
    ];
    const line = luminance(palette.pageInk);
    for (const { name, left, top, w, h } of buttons) {
      // The page in a border of 1 pt round the button.
      const page = compose({ left: left - 1, top: top - 1, width: w + 2, height: h + 2, scale }, items, loadPage);
      let [count, weak] = [0, 0];
      for (let y = 0; y < page.height; y++) {
        for (let x = 0; x < page.width; x++) {
          if (Math.min(x, y, page.width - 1 - x, page.height - 1 - y) >= scale) continue;
          count++;
          if (contrastOf(line, lum(page, 4 * (y * page.width + x))) < LINE_FLOOR) weak++;
        }
      }
      // The page has ink of its own: the tips of the sun's rays touch "Field N".
      expect({ name, weak: weak / count < 0.01 }).toEqual({ name, weak: true });
    }
  });
});

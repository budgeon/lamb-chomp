/// <reference types="jest" />
/**
 * The plain body behind a panel's pictures (art run 4: AC10, AC23). It is all the player
 * sees until the pictures are decoded, and never seen after that. `Panel.test.tsx` has the view.
 */
import { join } from 'path';

import manifest from '../../../assets/ui/manifest.json';
import { BODY_INSET, PANEL_BODY, PANEL_FAMILY, PANEL_MARGIN, PANEL_VARIANTS, panelWindows } from '../../play/uiArt';
import type { PanelPart } from '../../play/uiArt';
import { contrast } from '../__testutils__/colour';
import { compose, pictureLoader } from '../__testutils__/compose';
import type { FlatFill, LoadPicture } from '../__testutils__/compose';
import { panelInk } from '../palette';

const load: LoadPicture<PanelPart> = pictureLoader(join(__dirname, '../../../assets/ui'));
/** Largest change (0..255) the body may make to a pixel: a few on the line are 250 opaque, not 255. */
const UNSEEN = 5;

describe.each(PANEL_VARIANTS)('%s', (variant) => {
  it("has the colour of the panel's own paper, and its text is readable on it", () => {
    expect(PANEL_BODY[variant]).toBe(manifest.signatures.panels[variant].fill);
    expect(contrast(panelInk(variant), PANEL_BODY[variant])).toBeGreaterThanOrEqual(4.5);
  });

  it.each([1, 2, 3])('is hidden by the pictures, at %dx', (scale) => {
    const { min, arm, radius } = PANEL_FAMILY[variant];
    for (const [w, h] of [
      [min.width, min.height],
      [2 * arm.width, 2 * arm.height],
    ]) {
      const body: FlatFill = {
        colour: PANEL_BODY[variant],
        left: BODY_INSET,
        top: BODY_INSET,
        width: w - 2 * BODY_INSET,
        height: h - 2 * BODY_INSET,
        radius: radius - BODY_INSET,
      };
      const view = { left: -PANEL_MARGIN, top: -PANEL_MARGIN, width: w + 2 * PANEL_MARGIN, height: h + 2 * PANEL_MARGIN, scale };
      const windows = panelWindows(variant, w, h, scale);
      const [plain, withBody] = [compose(view, windows, load).data, compose(view, [body, ...windows], load).data];
      let worst = 0;
      for (let i = 0; i < plain.length; i++) worst = Math.max(worst, Math.abs(plain[i] - withBody[i]));
      expect(worst).toBeLessThanOrEqual(UNSEEN);
    }
  });
});

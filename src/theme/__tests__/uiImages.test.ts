/// <reference types="jest" />
/**
 * The written-out table of panels, swashes, stars, icons and lines: every picture
 * has its own file. Jest turns `require('x.png')` into `{ testUri: '…/x.png' }`.
 */
import { UI_PARTS } from '../../play/uiArt';
import { UI_IMAGES } from '../uiImages';

it('each of the 69 pictures points to its own file', () => {
  const files = Object.entries(UI_IMAGES).map(([part, source]) => [
    part,
    (source as unknown as { testUri: string }).testUri.split('assets/ui/')[1],
  ]);
  expect(files).toHaveLength(69);
  expect(files.map(([part]) => part).sort()).toEqual(Object.keys(UI_PARTS).sort());
  expect(files.map(([, file]) => file)).toEqual(files.map(([part]) => `${part}.png`));
});

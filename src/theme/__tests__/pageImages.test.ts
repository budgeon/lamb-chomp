/// <reference types="jest" />
/**
 * The written-out page picture table: every picture the layout can place has its
 * own file. Jest turns `require('x.png')` into `{ testUri: '…/x.png' }`.
 */
import { PAGE_PARTS } from '../../play/pageArt';
import { PAGE_IMAGES } from '../pageImages';

it('each of the five page pictures points to its own file', () => {
  const files = Object.entries(PAGE_IMAGES).map(([part, source]) => [
    part,
    (source as unknown as { testUri: string }).testUri.split('assets/page/')[1],
  ]);
  expect(files).toHaveLength(5);
  expect(files.map(([part]) => part).sort()).toEqual(Object.keys(PAGE_PARTS).sort());
  expect(files.map(([, file]) => file)).toEqual(files.map(([part]) => `${part}.png`));
});

/// <reference types="jest" />
import type { CellKind } from '../boardView';
import { tileArt } from '../tiles';

/** What `tileArt` picks for columns 0..3 of rows 0..3, as rows of ground (or piece) names. */
const grid = (kind: CellKind, part: 'ground' | 'piece') =>
  [0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => tileArt(kind, c, r)[part]).join(' '));

const all = (name: string) => Array(4).fill(Array(4).fill(name).join(' '));

/** Joining turns a null piece into an empty string. */
const NO_PIECE = all('');

describe('tileArt picks a drawing from the kind, column and row (AC3)', () => {
  it('grass: three drawings, shifted on every row', () => {
    expect(grid('grass', 'ground')).toEqual([
      'grass-0 grass-1 grass-2 grass-0',
      'grass-2 grass-0 grass-1 grass-2',
      'grass-1 grass-2 grass-0 grass-1',
      'grass-0 grass-1 grass-2 grass-0',
    ]);
    expect(grid('grass', 'piece')).toEqual(NO_PIECE);
  });

  it('tall grass: two drawings, by row', () => {
    expect(grid('tall grass', 'ground')).toEqual([
      'tall-0 tall-0 tall-0 tall-0',
      'tall-1 tall-1 tall-1 tall-1',
      'tall-0 tall-0 tall-0 tall-0',
      'tall-1 tall-1 tall-1 tall-1',
    ]);
    expect(grid('tall grass', 'piece')).toEqual(NO_PIECE);
  });

  it('soil: four drawings', () => {
    expect(grid('soil', 'ground')).toEqual([
      'soil-0 soil-3 soil-2 soil-1',
      'soil-1 soil-1 soil-1 soil-1',
      'soil-2 soil-3 soil-0 soil-1',
      'soil-3 soil-1 soil-3 soil-1',
    ]);
    expect(grid('soil', 'piece')).toEqual(NO_PIECE);
  });

  it('rock: two shapes in a checkerboard, on plain soil', () => {
    expect(grid('rock', 'piece')).toEqual([
      'rock-0 rock-1 rock-0 rock-1',
      'rock-1 rock-0 rock-1 rock-0',
      'rock-0 rock-1 rock-0 rock-1',
      'rock-1 rock-0 rock-1 rock-0',
    ]);
    expect(grid('rock', 'ground')).toEqual(all('soil-0'));
  });

  it.each([
    ['mud', 'mud'],
    ['flowerbed', 'flowerbed'],
    ['trampled flowerbed', 'trampled-flowerbed'],
  ] as const)('%s: one drawing, on plain soil', (kind, piece) => {
    expect(grid(kind, 'piece')).toEqual(all(piece));
    expect(grid(kind, 'ground')).toEqual(all('soil-0'));
  });
});

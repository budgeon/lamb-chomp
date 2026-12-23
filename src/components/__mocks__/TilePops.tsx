/**
 * Jest stand-in for `../TilePops` (enable with `jest.mock('../TilePops')` next to the
 * test). The real module imports Reanimated, whose native entry throws in Jest.
 *
 * It behaves as under Reduce Motion: nothing pops, there are no clippings, and every
 * tile shows its committed picture from the swipe on. The pops themselves are tested in
 * `TilePops.test.tsx` and `play/__tests__/pop.test.ts`.
 */
import { StyleSheet, View } from 'react-native';

import type * as Real from '../TilePops';

const NO_POPS: ReturnType<typeof Real.useTilePops> = { tiles: {}, live: [], clocks: [] };

export const useTilePops: typeof Real.useTilePops = () => NO_POPS;

export const TileLayerView: typeof Real.TileLayerView = ({ children }) => (
  <View style={StyleSheet.absoluteFill}>{children}</View>
);

export const Clippings = () => null;

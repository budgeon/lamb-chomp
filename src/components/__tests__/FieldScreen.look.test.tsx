/// <reference types="jest" />
/**
 * FieldScreen passes its `look` to the board (coin-shop plan T4/T5b, AC7).
 *
 * What this models: the real FieldScreen, Board and Cell rendered with
 * `test-renderer` inside the gesture and safe-area providers; Sheep is a plain
 * view that records the skin it was given. Colours are read from the host
 * views' flattened styles, and tiles from the picture files. Not modelled: pixels (Verify screenshots).
 */
import 'react-native-gesture-handler/jestSetup';

import { act } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { levelById } from '../../game/__testutils__/levels';
import { FENCE_LOOKS, PADDOCK_LOOKS, SHEEP_LOOKS, STARTER_LOOK } from '../../theme/cosmetics';
import type { Look, SheepLook } from '../../theme/cosmetics';
import { FieldScreen } from '../FieldScreen';

// The skin each sheep was last rendered with, by testID.
const mockSkins: Record<string, SheepLook> = {};
// The finish's Jest stand-in (Reduce Motion on by default: the card shows at once).
jest.mock('../Finish');
jest.mock('../Sheep', () => {
  const { View } = jest.requireActual('react-native');
  return {
    Sheep: ({ view, skin }: { view: { testID: string; label: string }; skin: SheepLook }) => {
      mockSkins[view.testID] = skin;
      return <View testID={view.testID} accessibilityLabel={view.label} />;
    },
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const metrics = {
  frame: { x: 0, y: 0, width: 375, height: 667 },
  insets: { top: 20, left: 0, right: 0, bottom: 0 },
};

/** Black Sheep, Hawthorn Hedge and Moonlit Pasture. */
const THEMED: Look = {
  sheep: SHEEP_LOOKS['skin-black'],
  fence: FENCE_LOOKS['fence-hedge'],
  paddock: PADDOCK_LOOKS['paddock-moonlit'],
};

let root: Root;

function host(id: string): TestInstance {
  const found = root.container.queryAll((n) => n.props.testID === id && typeof n.type === 'string');
  expect(found).toHaveLength(1);
  return found[0];
}
const style = (id: string) => StyleSheet.flatten(host(id).props.style);
/** The colour behind the tiles: the board's grid. */
const paper = () =>
  StyleSheet.flatten((host('board').children[0] as TestInstance).props.style).backgroundColor;
/** The picture files a cell shows, bottom first. */
const tileFiles = (cell: TestInstance) =>
  cell
    .queryAll((n) => n.props.source !== undefined)
    .map((n) => ([n.props.source].flat()[0] as { testUri: string }).testUri.split('assets/tiles/')[1]);

/** Mounts field 1 (cells 0,0 and 1,0 are grass, two different drawings) and lays out the paddock. */
function mount(look?: Look) {
  const level = levelById('field-01');
  act(() => {
    root.render(
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider initialMetrics={metrics}>
          <FieldScreen
            level={level}
            index={0}
            best={undefined}
            onClear={jest.fn()}
            onOpenFields={() => {}}
            {...(look ? { look } : {})}
          />
        </SafeAreaProvider>
      </GestureHandlerRootView>,
    );
  });
  act(() => {
    host('paddock').props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 400 } } });
  });
}

beforeEach(() => {
  for (const k of Object.keys(mockSkins)) delete mockSkins[k];
  root = createRoot();
});

afterEach(() => {
  act(() => root.unmount());
});

describe('FieldScreen look (AC7)', () => {
  it('with no look, the board renders the starter look', () => {
    mount();
    expect(style('board').borderColor).toBe(STARTER_LOOK.fence.fence);
    expect(paper()).toBe(STARTER_LOOK.paddock.paper);
    expect(tileFiles(host('cell-0-0'))).toEqual(['summer-grass-0.png']);
    expect(tileFiles(host('cell-1-0'))).toEqual(['summer-grass-1.png']);
    expect(mockSkins['sheep-0']).toBe(STARTER_LOOK.sheep);
  });

  it('a look passed in reaches the board: fence, paddock tiles and sheep skin', () => {
    mount(THEMED);
    expect(style('board').borderColor).toBe(THEMED.fence.fence);
    expect(paper()).toBe(THEMED.paddock.paper);
    expect(tileFiles(host('cell-0-0'))).toEqual(['moonlit-grass-0.png']);
    expect(tileFiles(host('cell-1-0'))).toEqual(['moonlit-grass-1.png']);
    expect(mockSkins['sheep-0']).toBe(THEMED.sheep);
  });
});

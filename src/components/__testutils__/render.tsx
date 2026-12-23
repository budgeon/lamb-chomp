/** Renders one component at a set window size and text size, for the tests of the shared drawn components. */
import { act } from 'react';
import type { ReactElement } from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import type { ImageStyle, TextStyle } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createRoot } from 'test-renderer';
import type { Root, TestInstance } from 'test-renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

/** Renders in a new root and returns its container. Call `unmount` after each test. */
export function render(element: ReactElement, { width = 375, height = 667, scale = 2, fontScale = 1, top = 20 } = {}): TestInstance {
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height, scale, fontScale });
  act(() => root?.unmount());
  root = createRoot({ textComponentTypes: ['Text', 'RCTText'] });
  const metrics = { frame: { x: 0, y: 0, width, height }, insets: { top, left: 0, right: 0, bottom: 0 } };
  act(() => root!.render(<SafeAreaProvider initialMetrics={metrics}>{element}</SafeAreaProvider>));
  return root.container;
}

export function unmount(): void {
  act(() => root?.unmount());
  root = null;
  jest.restoreAllMocks();
}

export const styleOf = (n: TestInstance) => (StyleSheet.flatten(n.props.style) ?? {}) as TextStyle & ImageStyle;
export const byTestID = (under: TestInstance, id: string): TestInstance => {
  const [found] = under.queryAll((n) => n.props.testID === id);
  if (!found) throw new Error(`no element with testID ${id}`);
  return found;
};
export const pictures = (under: TestInstance) => under.queryAll((n) => n.props.source !== undefined);
/** The views that hold text of their own, in order. */
export const texts = (under: TestInstance) => under.queryAll((n) => n.children.length > 0 && n.children.every((c) => typeof c === 'string'));

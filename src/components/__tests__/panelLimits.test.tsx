/// <reference types="jest" />
/**
 * No drawing is laid out larger or smaller than its pictures reach (AC16, Review 1):
 * every panel and rule on every screen, in the windows an iPad gives the app, on its
 * side, upright and beside another app, and at every text size. A panel past its limit
 * has a hole in its outline.
 *
 * What this models: the rendered styles, through `layout.ts`, which says what it leaves
 * out. Not modelled: the system font, used when ours do not load.
 */
import 'react-native-gesture-handler/jestSetup';

import { act } from 'react';
import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import type { TestInstance } from 'test-renderer';

import { LEVELS } from '../../game';
import type { Level } from '../../game';
import { defaultProgress } from '../../play/progress';
import type { ClearOutcome, Progress } from '../../play/progress';
import type * as Session from '../../play/session';
import { PANEL_MARGIN, UI_PARTS, panelProblem, ruleProblem } from '../../play/uiArt';
import { PRO_MAX, SE, TEXT_SIZES } from '../../play/__testutils__/fieldRows';
import { panelVariant, uiPart } from '../__testutils__/glyphs';
import { layoutOf } from '../__testutils__/layout';
import type { Frame } from '../__testutils__/layout';
import { byTestID, render, unmount } from '../__testutils__/render';
import { Rule } from '../Drawing';
import { FieldList } from '../FieldList';
import { FieldScreen } from '../FieldScreen';
import { Panel } from '../Panel';
import { Shop } from '../Shop';

jest.mock('../Finish');
jest.mock('../TilePops');
// Sheep are no panels, and Reanimated does not load without its own setup.
jest.mock('../Sheep', () => ({ Sheep: () => null }));

jest.mock('../../play/session', () => {
  const actual = jest.requireActual<typeof Session>('../../play/session');
  const initialSession = (level: Level) => {
    const session = actual.initialSession(level);
    if (level.id === 'cleared') return { ...session, game: { ...session.game, grass: session.game.grass.map(() => 0) } };
    if (level.id === 'failed') return { ...session, game: { ...session.game, failed: true }, history: [session.start] };
    return session;
  };
  return { ...actual, initialSession };
});

afterEach(unmount);

/** iPads on their side, 744 to 1032 pt high. */
const LANDSCAPE = [[1080, 810], [1133, 744], [1180, 820], [1194, 834], [1210, 834], [1366, 1024], [1376, 1032]];
/** Upright, beside another app, and phones. */
const OTHERS = [[320, 568], [320, 1032], [375, 667], [375, 744], [440, 956], [507, 1024], [678, 1032], [744, 1133], [834, 1194], [981, 1024], [1032, 1376]];
const WINDOWS = [...LANDSCAPE, ...OTHERS];
/** The accessibility sizes are all drawn as XXXL is: the largest stands for them. */
const SIZES = TEXT_SIZES.filter((size) => size <= 1.353 || size === Math.max(...TEXT_SIZES));

const noop = () => {};
const badge = { stars: 3, badge: true, bestMoves: 88 } as const;
/** Four fields of each world, so every kind of row and tile is there. */
const LIST_LEVELS = [1, 2, 3, 4, 5].flatMap((world) => LEVELS.filter((level) => level.world === world).slice(0, 4));
const RICH: Progress = {
  ...defaultProgress(),
  coins: 99999,
  fields: Object.fromEntries(LIST_LEVELS.slice(0, 10).map(({ id }) => [id, badge])),
};
/** Fields that start as if already played (the mock of `initialSession`). */
const CLEARED: Level = { ...LEVELS[0], id: 'cleared' };
const FAILED: Level = { ...LEVELS[0], id: 'failed' };
const outcome: ClearOutcome = { stars: 3, badge: true, moves: 88, coins: 25, firstClear: true, newBest: true, best: badge };

const field = (level: Level, onNext?: () => void) => (
  <GestureHandlerRootView style={StyleSheet.absoluteFill}>
    <FieldScreen level={level} index={99} best={badge} onClear={() => outcome} onNext={onNext} onOpenFields={noop} />
  </GestureHandlerRootView>
);
const list = <FieldList levels={LIST_LEVELS} progress={RICH} onOpenField={noop} onBack={noop} onOpenShop={noop} />;
const shop = (coins: number) => <Shop progress={{ ...RICH, coins }} onBuy={noop} onEquip={noop} onBack={noop} />;

interface Screen {
  name: string;
  element: ReactElement;
  /** Buttons to press first, by testID. */
  press?: string[];
  /** How many panels it has, so that none can go unseen. */
  panels: number;
  rules?: number;
}
const SCREENS: Screen[] = [
  { name: 'the field', element: field(LEVELS[99]), panels: 3 },
  { name: 'a failed field', element: field(FAILED), panels: 3 },
  // The card, its badge and its two buttons.
  { name: 'the cleared card', element: field(CLEARED, noop), panels: 3 + 4 },
  { name: 'the last cleared card', element: field(CLEARED), panels: 3 + 3 },
  // Back, the coin pill, 20 tiles, 10 badges and the haptics switch; a line for each world and one above the switch.
  { name: 'the field list', element: list, panels: 2 + 20 + 10 + 1, rules: 5 + 1 },
  // Back, the coins, three tabs, three rows and two actions; the equipped look has no button.
  { name: 'the Shop, rich', element: shop(99999), press: ['shop-item-skin-black'], panels: 2 + 3 + 3 + 2 },
  { name: 'the Shop, poor', element: shop(0), press: ['shop-tab-paddock'], panels: 2 + 3 + 3 + 2 },
  // The card and its two buttons.
  { name: 'the buy confirm', element: shop(99999), press: ['shop-tab-fence', 'shop-action-fence-hedge'], panels: 10 + 3 },
];

function open({ element, press = [] }: Pick<Screen, 'element' | 'press'>, [width, height]: number[], fontScale = 1) {
  const phone = width === PRO_MAX.width ? PRO_MAX : SE;
  const root = render(element, { width, height, scale: phone.scale, top: phone === PRO_MAX ? phone.top : 24, fontScale });
  for (const id of press) {
    const host = byTestID(root, id);
    act(() => host.props.onClick({ currentTarget: host, target: host, nativeEvent: {} }));
  }
  const frames = layoutOf(root);
  const at = (n: TestInstance): Frame => frames.get(n)!;
  const panels = [...frames.keys()].flatMap((n) => {
    const variant = panelVariant(n);
    if (!variant) return [];
    const { left, top, width: w, height: h } = at(n);
    const box = { left: left + PANEL_MARGIN, top: top + PANEL_MARGIN, width: w - 2 * PANEL_MARGIN, height: h - 2 * PANEL_MARGIN };
    return [{ variant, box }];
  });
  // A rule's two halves lie in windows inside it.
  const rules = [...new Set([...frames.keys()].filter((n) => uiPart(n) === 'rule').map((n) => n.parent!.parent!))].map(at);
  return { root, at, panels, rules };
}
const right = ({ left, width }: Frame) => left + width;
/** Sizes that are added up are not whole numbers. */
const ERROR = 1e-6;

describe('every drawing is within the reach of its pictures, and inside the window', () => {
  it.each(WINDOWS.flatMap((window) => SCREENS.map((screen) => ({ size: window.join(' x '), window, name: screen.name, screen }))))(
    '$name in a window of $size',
    ({ window, screen }) => {
      const wrong: string[] = [];
      for (const fontScale of SIZES) {
        const { panels, rules } = open(screen, window, fontScale);
        expect([panels.length, rules.length]).toEqual([screen.panels, screen.rules ?? 0]);
        const say = (what: string | null) => what && wrong.push(`text ${fontScale}: ${what}`);
        for (const { variant, box } of panels) {
          say(panelProblem(variant, box.width, box.height, ERROR));
          // The list scrolls; everything else must be on the screen.
          const below = !screen.rules && box.top + box.height > window[1];
          if (box.left < 0 || right(box) > window[0] || box.top < 0 || below) say(`${variant} leaves the window`);
        }
        for (const { width } of rules) say(ruleProblem(width, ERROR));
      }
      expect(wrong).toEqual([]);
    },
  );
});

describe('in a wide window the columns stand in the middle', () => {
  it.each(LANDSCAPE)('%d x %d', (...window) => {
    const [width] = window;
    const { root, at, rules } = open({ element: list }, window);
    const edges = (from: Frame, to = from) => [from.left, width - right(to)];
    const side = (width - 1008) / 2;
    for (let world = 1; world <= 5; world++) {
      const header = byTestID(root, `world-header-${world}`);
      // The header itself hides the tiles under it across the whole window.
      expect(at(header)).toMatchObject({ left: 0, width });
      expect(edges(at(header.children[0] as TestInstance))).toEqual([side, side]);
      const [first, last] = [4 * world - 3, 4 * world].map((n) => at(byTestID(root, `field-tile-${n}`)));
      expect(edges(first, last)).toEqual([side, side]);
      expect([first.width, first.height]).toEqual([243, 243]);
    }
    for (const rule of rules) expect(edges(rule)).toEqual([side, side]);

    const controls = open({ element: field(LEVELS[99]) }, window);
    const [undo, restart] = ['undo-button', 'restart-button'].map((id) => controls.at(byTestID(controls.root, id)));
    expect(edges(undo, restart).map((e) => e.toFixed(3))).toEqual(Array(2).fill(((width - 1034) / 2).toFixed(3)));
    expect([undo.width, restart.width, restart.left - right(undo)]).toEqual([512, 512, 10]);
  });
});

it.each(OTHERS)('up to a 1032 pt window tiles, Undo and Restart reach the margins: %d x %d', (...window) => {
  const [width] = window;
  const { root, at, rules } = open({ element: list }, window);
  const [first, last] = [1, 4].map((n) => at(byTestID(root, `field-tile-${n}`)));
  expect([first.left, first.width, right(last)]).toEqual([16, (width - 68) / 4, width - 16]);
  for (const rule of rules) expect([rule.left, rule.width]).toEqual([16, width - 32]);
  const controls = open({ element: field(LEVELS[99]) }, window);
  const [undo, restart] = ['undo-button', 'restart-button'].map((id) => controls.at(byTestID(controls.root, id)));
  expect([undo.left, undo.width, restart.width, right(restart)]).toEqual([16, (width - 42) / 2, (width - 42) / 2, width - 16]);
});

it.each([
  [375, 30, 315],
  [440, 30, 380],
  // The card is 560 pt wide and the button 512, both in the middle.
  [744, 116, 512],
  [1376, 432, 512],
])('Fields alone on the last cleared card, in a window %d pt wide', (width, left, wide) => {
  const { root, at } = open({ element: field(CLEARED) }, [width, 1032]);
  expect(at(byTestID(root, 'clear-fields-button'))).toMatchObject({ left, width: wide });
});

describe('the check itself', () => {
  it('lays the field screen out as measured in the app, with no safe area below', () => {
    const paddock = (window: number[], top: number) => {
      const root = render(field(LEVELS[0]), { width: window[0], height: window[1], top, scale: window[0] === 440 ? 3 : 2 });
      return layoutOf(root).get(byTestID(root, 'paddock'))!;
    };
    expect(paddock([375, 667], 20)).toMatchObject({ left: 16, top: 147, width: 343, height: 396 });
    const { top, height } = paddock([440, 956], 62);
    expect([top, height - 34].map((v) => v.toFixed(2))).toEqual(['188.33', '609.67']);
  });

  it('sees a panel and a rule that are too large, and a panel that is too small', () => {
    const box = (width: number, height: number, child: ReactElement) => open({ element: <View style={{ width, height }}>{child}</View> }, [1376, 1032]);
    const { variant, box: wide } = box(513, 48, <Panel variant="cream" />).panels[0];
    expect(panelProblem(variant, wide.width, wide.height, ERROR)).toMatch('cream cannot be 513 x 48 pt');
    const low = box(200, 33, <Panel variant="cream" />).panels[0].box;
    expect(panelProblem('cream', low.width, low.height, ERROR)).toMatch('cream cannot be 200 x 33 pt');
    const [rule] = box(1009, 48, <Rule y={40} />).rules;
    expect(rule).toMatchObject({ width: 1009, height: UI_PARTS.rule.height });
    expect(ruleProblem(rule.width, ERROR)).toMatch('at most 1008 pt long, not 1009');
  });
});

import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { Activity, useEffect, type ComponentProps, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { EditionProvider, FeedGround, FontSizeProvider } from '@slovo/ui';
import { CardGroundContext, CardTabs } from './CardTabs';
import { layOutRoom, measureLines } from '../primitives/text-fit.testing';
import { useWholeBlock, WholeLinesText } from '../primitives/WholeLines';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useWordTextSizes } from '../providers/FontSizeProvider';
import { TapsProvider, type ControlTapped } from '../providers/TapsProvider';
import { testStrings } from '../test-strings';
import { ExampleMark } from './ExampleMark';
import { WordHistory } from './WordCard';
import { coreTokens, entryCardFrame, photoScrim, typeRoles, typeStyle } from '../tokens';

type Key = 'essence' | 'example' | 'history';
const tabs: readonly [{ readonly key: Key }, ...{ readonly key: Key }[]] = [
  { key: 'essence' },
  { key: 'example' },
  { key: 'history' },
];
const names: Record<Key, string> = {
  essence: 'Essence',
  example: 'Example',
  history: 'Word history',
};

async function renderTabs(
  sources?: readonly string[],
  tapped: ControlTapped = () => undefined,
  photo?: ComponentProps<typeof FeedGround>['photo'],
) {
  // The opened tab scrolls in a gesture-handler scroll view, which needs the app's gesture root.
  await render(
    <GestureHandlerRootView>
      <EditionProvider
        edition={{ locale: 'en' }}
        strings={testStrings({
          wordCard: {
            tabMore: 'More',
            tabLess: 'Less',
            tabSource: 'Source',
            ownSource: 'Our own editing',
          },
        })}
      >
        <TapsProvider tapped={tapped}>
          <FeedGround photo={photo}>
            <CardTabs testID="word" tabs={tabs} nameOf={(tab) => names[tab.key]} sources={sources}>
              {(tab) => <Text>{names[tab.key]} content</Text>}
            </CardTabs>
          </FeedGround>
        </TapsProvider>
      </EditionProvider>
    </GestureHandlerRootView>,
  );
}

const label = (name: string) => screen.getByText(name, { exact: true });

describe("an Entry card's tab bar (board XEntry2)", () => {
  it('has no line over a Feed Background, and the mark under the name of the selected tab', async () => {
    await renderTabs(undefined, undefined, { source: 7, brightest: 0.85 });
    expect(screen.getByTestId('word-tab-essence').parent).toHaveStyle({
      borderTopColor: 'transparent',
    });

    await fireEvent.press(screen.getByRole('tab', { name: 'Example' }));
    expect(screen.queryByTestId('word-tab-essence-bar')).toBeNull();
    expect(screen.getByTestId('word-tab-example-bar')).toHaveStyle({
      top: '100%',
      backgroundColor: coreTokens.colors.dark.accent,
    });
    expect(screen.getByRole('tab', { name: 'Example' })).toBeSelected();
  });

  it('gives every pair of names the same air, never under the least, their names centred, under a 2 px line (check 15.11)', async () => {
    await renderTabs();

    // The tab bar is the tabs' parent, the `tablist`.
    const tablist = screen.getByTestId('word-tab-essence').parent;
    expect(tablist).toHaveProp('accessibilityRole', 'tablist');
    expect(tablist).toHaveStyle({
      flexDirection: 'row',
      borderTopWidth: entryCardFrame.tabBar.line,
    });
    for (const { key } of tabs)
      expect(screen.getByTestId(`word-tab-${key}`)).toHaveStyle({
        // Each column is its name and an equal share of the room left, so the air between
        // names is the same; a long name shrinks its column, and the padding stays between.
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: 'auto',
        paddingHorizontal: entryCardFrame.tabBar.nameGap / 2,
        height: entryCardFrame.tabBar.height,
        alignItems: 'center',
        justifyContent: 'center',
      });
    expect(label('Word history')).toHaveStyle({ textAlign: 'center' });
    expect(screen.getByTestId('word-tab-content')).toHaveStyle({ gap: entryCardFrame.panelGap });
    expect(entryCardFrame.panelGap).toBe(14);
  });

  it('names the selected tab in the heavier role in ink and the others in the lighter one', async () => {
    await renderTabs();

    expect(label('Essence')).toHaveStyle({
      fontSize: typeRoles.cardTabSelected.size,
      fontWeight: typeRoles.cardTabSelected.weight,
    });
    expect(label('Example')).toHaveStyle({
      fontSize: typeRoles.cardTab.size,
      fontWeight: typeRoles.cardTab.weight,
    });

    await fireEvent.press(screen.getByTestId('word-tab-example'));
    expect(label('Example')).toHaveStyle({ fontWeight: typeRoles.cardTabSelected.weight });
    expect(label('Essence')).toHaveStyle({ fontWeight: typeRoles.cardTab.weight });
  });

  it('marks the selected tab with the red bar from 18 % to 82 % of its column, over the line', async () => {
    await renderTabs();

    expect(screen.getByTestId('word-tab-essence-bar')).toHaveStyle({
      position: 'absolute',
      top: entryCardFrame.tabMark.top,
      left: entryCardFrame.tabMark.inset,
      right: entryCardFrame.tabMark.inset,
    });
    expect(entryCardFrame.tabMark).toMatchObject({ top: -2, inset: '18%' });
    expect(screen.queryByTestId('word-tab-example-bar')).toBeNull();
  });
});

describe("an Entry card's tab content", () => {
  it('draws only the selected tab on opening, so a Feed swipe mounts one tab, and another on its first visit', async () => {
    await renderTabs();

    expect(screen.getByText('Essence content')).toBeOnTheScreen();
    expect(screen.queryByText('Example content')).toBeNull();
    expect(screen.queryByText('Word history content')).toBeNull();

    await fireEvent.press(screen.getByTestId('word-tab-example'));
    expect(screen.getByText('Example content')).toBeOnTheScreen();
    expect(screen.queryByText('Essence content')).toBeNull();
    expect(screen.queryByText('Word history content')).toBeNull();
  });

  it("tells each tap of a tab by the tab's test ID, the source tab too, and nothing before a tap", async () => {
    const tapped = jest.fn<ControlTapped>();
    await renderTabs(['Dictionary'], tapped);
    expect(tapped).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('word-tab-example'));
    await fireEvent.press(screen.getByTestId('word-tab-history'));
    await fireEvent.press(screen.getByTestId('word-tab-source'));

    expect(tapped.mock.calls).toEqual([
      ['word-tab-example'],
      ['word-tab-history'],
      ['word-tab-source'],
    ]);
    // The tap still opens its tab.
    expect(screen.getByTestId('word-source-0')).toBeOnTheScreen();
  });
});

/** Names the text size it is drawn at. */
function DrawnAt() {
  const { size } = useWordTextSizes();
  return <Text testID="drawn-at">{size}</Text>;
}

describe("an Entry card's tab on the three-step ladder", () => {
  it('steps down one step at a time to the system step, then keeps the frame and offers More', async () => {
    await render(
      <GestureHandlerRootView>
        <EditionProvider
          edition={{ locale: 'en' }}
          strings={testStrings({
            wordCard: { tabMore: 'More', tabLess: 'Less', tabSource: 'Source' },
          })}
        >
          <FontSizeProvider size={'largest'}>
            <CardTabs testID="word" tabs={tabs} nameOf={(tab) => names[tab.key]}>
              {() => <DrawnAt />}
            </CardTabs>
          </FontSizeProvider>
        </EditionProvider>
      </GestureHandlerRootView>,
    );
    const layout = async (testID: string, height: number) => {
      await fireEvent(screen.getByTestId(testID), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 358, height } },
      });
    };
    await layout('word-tab-panel', 200);
    expect(screen.getByTestId('drawn-at')).toHaveTextContent('largest');

    // Too tall at every step: each layout takes the next step down, until the floor clamps.
    for (const step of ['larger', 'system', 'system']) {
      await layout('word-tab-content', 2000);
      expect(screen.getByTestId('drawn-at')).toHaveTextContent(step);
    }
    await layout('word-tab-more', 16);

    expect(screen.getByTestId('word-tab-more')).toBeOnTheScreen();
    expect(screen.getByTestId('word-tab-clip')).toHaveStyle({
      overflow: 'hidden',
      height: 200 - 16 - entryCardFrame.moreGap,
    });
    // At the floor it goes no further down.
    await layout('word-tab-content', 2000);
    expect(screen.getByTestId('drawn-at')).toHaveTextContent('system');
  });

  // Owner's phone 09.12: on a tab switch the text jumped through every size it tried.
  it('hides the content while it tries sizes and shows it once one fits', async () => {
    await render(
      <GestureHandlerRootView>
        <EditionProvider
          edition={{ locale: 'en' }}
          strings={testStrings({ wordCard: { tabMore: 'More', tabLess: 'Less' } })}
        >
          <FontSizeProvider size={'largest'}>
            <CardTabs testID="word" tabs={tabs} nameOf={(tab) => names[tab.key]}>
              {() => <DrawnAt />}
            </CardTabs>
          </FontSizeProvider>
        </EditionProvider>
      </GestureHandlerRootView>,
    );
    const layout = async (testID: string, height: number) => {
      await fireEvent(screen.getByTestId(testID, { includeHiddenElements: true }), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 358, height } },
      });
    };
    const content = () => screen.getByTestId('word-tab-content', { includeHiddenElements: true });
    // Before the room and the drawn height are known, nothing shows.
    expect(content()).toHaveStyle({ opacity: 0 });
    await layout('word-tab-panel', 200);
    expect(content()).toHaveStyle({ opacity: 0 });
    // Too tall: the next size is tried, still unseen.
    await layout('word-tab-content', 2000);
    expect(screen.getByTestId('drawn-at', { includeHiddenElements: true })).toHaveTextContent(
      'larger',
    );
    expect(content()).toHaveStyle({ opacity: 0 });
    // It fits: it shows.
    await layout('word-tab-content', 150);
    expect(content()).not.toHaveStyle({ opacity: 0 });

    // Another tab starts over, unseen until it fits.
    await fireEvent.press(screen.getByTestId('word-tab-example'));
    expect(content()).toHaveStyle({ opacity: 0 });
    await layout('word-tab-panel', 200);
    await layout('word-tab-content', 150);
    expect(content()).not.toHaveStyle({ opacity: 0 });
  });

  it('shows the content once it is clamped at the floor', async () => {
    await renderTabs();
    const layout = async (testID: string, height: number) => {
      await fireEvent(screen.getByTestId(testID, { includeHiddenElements: true }), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 358, height } },
      });
    };
    await layout('word-tab-panel', 200);
    for (let size = 0; size < 4 && screen.queryByTestId('word-tab-more') === null; size++)
      await layout('word-tab-content', 2000);
    expect(screen.getByTestId('word-tab-content', { includeHiddenElements: true })).toHaveStyle({
      opacity: 0,
    });
    // The clamped content is drawn anew, and the device reports it.
    await layout('word-tab-content', 2000);
    expect(screen.getByTestId('word-tab-more')).toBeOnTheScreen();
    expect(screen.getByTestId('word-tab-content')).not.toHaveStyle({ opacity: 0 });
  });
});

describe("an Entry card's clamped tab (owner 13.11)", () => {
  it('puts the More link in the room right under the clip, its touch target in hitSlop', async () => {
    await renderTabs();
    const layout = async (testID: string, height: number) => {
      await fireEvent(screen.getByTestId(testID), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 358, height } },
      });
    };
    await layout('word-tab-panel', 200);
    // Too tall at every size down to the floor, so the tab is clamped.
    for (let size = 0; size < 4 && screen.queryByTestId('word-tab-more') === null; size++)
      await layout('word-tab-content', 2000);
    await layout('word-tab-more', 16);

    const panel = screen.getByTestId('word-tab-panel');
    const clip = screen.getByTestId('word-tab-clip');
    const more = screen.getByTestId('word-tab-more');
    // The clip and the link under it with a little air, in the room; with no line reported the
    // clip takes what the link and the air leave (owner 13.11).
    expect(clip.parent).toBe(panel);
    expect(more.parent).toBe(panel);
    expect(clip).toHaveStyle({ overflow: 'hidden', height: 200 - 16 - entryCardFrame.moreGap });
    expect(more).toHaveStyle({ marginTop: entryCardFrame.moreGap });
    expect(more).not.toHaveStyle({ minHeight: 44 });
    expect(more).toHaveProp('hitSlop', { top: 14, bottom: 14 });
  });

  it('opens into a scroll that fills the room down to the Less link, where the More link was (owner 13.11)', async () => {
    await renderTabs();
    const layout = async (testID: string, height: number) => {
      await fireEvent(screen.getByTestId(testID), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 358, height } },
      });
    };
    await layout('word-tab-panel', 200);
    for (let size = 0; size < 4 && screen.queryByTestId('word-tab-more') === null; size++)
      await layout('word-tab-content', 2000);
    await layout('word-tab-more', 16);
    expect(screen.getByTestId('word-tab-more')).toHaveProp('accessibilityLabel', 'More');
    await fireEvent.press(screen.getByTestId('word-tab-more'));

    const panel = screen.getByTestId('word-tab-panel');
    const scroll = screen.getByTestId('word-tab-scroll');
    const less = screen.getByTestId('word-tab-less');
    expect(less).toHaveProp('accessibilityLabel', 'Less');
    // The Less link sits in the room under the scroll, as the More link did, so the room keeps its
    // height and the scroll (a scroll view grows and shrinks to fill its column) takes all of
    // it but the link's line and the same little air.
    expect(less.parent).toBe(panel);
    expect(panel.children.at(-1)).toBe(less);
    expect(within(panel).getByTestId('word-tab-scroll')).toBe(scroll);
    expect(less).toHaveStyle({ marginTop: entryCardFrame.moreGap });
    expect(less).not.toHaveStyle({ minHeight: 44 });
    expect(less).toHaveProp('hitSlop', { top: 14, bottom: 14 });
    // The text keeps clear of the scroll bar at the right edge (owner 14.11).
    expect(StyleSheet.flatten(scroll.props['contentContainerStyle'])).toMatchObject({
      paddingRight: entryCardFrame.scrollGutter,
    });
  });
});

// Review 1128 (2, 3): the last line shown fades into its owner's ground, at the end of its text.
const ground = '#123456';
/** The chips drawn, which Jest measures apart from the text. */
const chips = new Set<unknown>();

/** A block under the text, as a row of link chips. */
function Chip() {
  const { ref, onLayout } = useWholeBlock();
  useEffect(() => {
    chips.add(ref.current);
  }, [ref]);
  return <View testID="chip" ref={ref} onLayout={onLayout} />;
}

/** The tabs of `renderClamped`, drawn in `around`. */
function clampedTree(withChip: boolean, around: (tabs: ReactNode) => ReactNode) {
  return (
    <GestureHandlerRootView>
      <EditionProvider
        edition={{ locale: 'en' }}
        strings={testStrings({ wordCard: { tabMore: 'More', tabLess: 'Less' } })}
      >
        <CardGroundContext value={ground}>
          {around(
            <CardTabs testID="word" tabs={tabs} nameOf={(tab) => names[tab.key]}>
              {() => (
                <>
                  <WholeLinesText testID="lines">Lines</WholeLinesText>
                  {withChip && <Chip />}
                </>
              )}
            </CardTabs>,
          )}
        </CardGroundContext>
      </EditionProvider>
    </GestureHandlerRootView>
  );
}

/** A clamped tab of `count` lines (ten, or four with `withChip`) of 28 drawn 12 in and 4 down, the sixth `last` wide, a chip after the fourth with `withChip`. */
async function renderClamped({
  last,
  withChip = false,
  count = withChip ? 4 : 10,
  room = 200,
  around = (tabs) => tabs,
}: {
  last: number;
  withChip?: boolean;
  count?: number;
  room?: number;
  /** What the tabs are drawn in, as a screen another tab may hide. */
  around?: (tabs: ReactNode) => ReactNode;
}) {
  // Jest measures no view, and its views share one measureLayout: each text sits 12 in and 4 down
  // in the content, the chip 120 down.
  jest
    .spyOn(Text.prototype as ComponentRef<typeof Text>, 'measureLayout')
    .mockImplementation(function (this: unknown, _content, done) {
      if (chips.has(this)) done(0, 120, 358, 50);
      else done(12, 4, 300, 28);
    });
  await render(clampedTree(withChip, around));
  const layout = async (testID: string, height: number) => {
    await fireEvent(screen.getByTestId(testID), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 358, height } },
    });
  };
  await layout('word-tab-panel', room);
  for (let size = 0; size < 4 && screen.queryByTestId('word-tab-more') === null; size++)
    await layout('word-tab-content', 2000);
  await layout('word-tab-more', 16);
  await fireEvent(screen.getByTestId('lines'), 'textLayout', {
    nativeEvent: {
      lines: [
        ...Array.from({ length: count }, (_, index) => ({
          x: 0,
          y: index * 28,
          width: index === 5 ? last : 300,
          height: 28,
        })),
        // With the chip, a line under it, 200–228, that the clip hides.
        ...(withChip ? [{ x: 0, y: 196, width: 300, height: 28 }] : []),
      ],
    },
  });
  if (withChip) await layout('chip', 50);
}

/** The stops of the gradient drawn under `node`, as react-native-svg hands them to the native view. */
function gradientOf(node: ReturnType<typeof screen.getByTestId>): unknown {
  if (node.type === 'RNSVGLinearGradient') return node.props['gradient'];
  for (const child of node.children) {
    if (typeof child === 'string') continue;
    const found = gradientOf(child);
    if (found !== undefined) return found;
  }
  return undefined;
}

describe("an Entry card's clamped tab fade (review 1128)", () => {
  it('fades the last line shown at the end of its text into the ground its owner gives', async () => {
    // The room under the link and its air is 200 − 16 − 8 = 176: the sixth line, 144–172, is the last.
    await renderClamped({ last: 250 });

    const fade = screen.getByTestId('word-tab-fade', { includeHiddenElements: true });
    expect(StyleSheet.flatten(fade.props['style'])).toMatchObject({
      position: 'absolute',
      top: 144,
      left: 12 + 250 - entryCardFrame.moreFade,
    });
    expect(fade).toHaveProp('width', entryCardFrame.moreFade);
    expect(fade).toHaveProp('height', 28);
    // The gradient runs from the ground, clear, to the ground, opaque (react-native-svg packs ARGB).
    expect(gradientOf(fade)).toEqual([0, 0x123456, 1, 0xff123456 | 0]);
  });

  it('fades no further left than where a short line starts', async () => {
    await renderClamped({ last: 30 });

    const fade = screen.getByTestId('word-tab-fade', { includeHiddenElements: true });
    expect(StyleSheet.flatten(fade.props['style'])).toMatchObject({ top: 144, left: 0 });
    expect(fade).toHaveProp('width', 12 + 30);
  });

  it('fades nothing when the clip ends under a block, such as a row of chips', async () => {
    // Four lines, 4–116, then the chip 120–170, the last whole row above 176, a line hidden under it.
    await renderClamped({ last: 300, withChip: true });

    expect(screen.getByTestId('word-tab-clip')).toHaveStyle({ height: 170 });
    expect(screen.queryByTestId('word-tab-fade', { includeHiddenElements: true })).toBeNull();
  });
});

// The Feed's Word of the Day: «Суть» clamped inside the Word's history under its definition.
describe("an Entry card's tab clamped inside the Word's history", () => {
  it('fades the last history line shown and offers the More link', async () => {
    // The definition's text sits 12 in and 4 down in the content, the history's text 0 in and 140
    // down, under its heading: each text is placed by the order its lines arrive in.
    const placed = new Map<unknown, readonly [number, number]>();
    const places = [
      [12, 4],
      [0, 140],
    ] as const;
    jest
      .spyOn(Text.prototype as ComponentRef<typeof Text>, 'measureLayout')
      .mockImplementation(function (this: unknown, _content, done) {
        const [left, top] = placed.get(this) ?? places[placed.size] ?? [0, 0];
        placed.set(this, [left, top]);
        done(left, top, 300, 28);
      });
    await render(
      <GestureHandlerRootView>
        <EditionProvider
          edition={{ locale: 'en' }}
          strings={testStrings({ wordCard: { tabMore: 'More', tabLess: 'Less' } })}
        >
          <CardGroundContext value={ground}>
            <CardTabs testID="word" tabs={tabs} nameOf={(tab) => names[tab.key]}>
              {() => (
                <>
                  <WholeLinesText testID="definition">Definition</WholeLinesText>
                  <WordHistory history="History" onShown={undefined} />
                </>
              )}
            </CardTabs>
          </CardGroundContext>
        </EditionProvider>
      </GestureHandlerRootView>,
    );
    const layout = async (testID: string, height: number) => {
      await fireEvent(screen.getByTestId(testID), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 358, height } },
      });
    };
    const textLayout = async (text: ReturnType<typeof screen.getByText>, widths: number[]) => {
      await fireEvent(text, 'textLayout', {
        nativeEvent: {
          lines: widths.map((width, index) => ({ x: 0, y: index * 28, width, height: 28 })),
        },
      });
    };
    await layout('word-tab-panel', 200);
    // Too tall at every size, so it is clamped at the floor.
    for (let size = 0; size < 4; size++) await layout('word-tab-content', 2000);
    // The definition's four lines, 4–116, then the history's, 140–168 the last above 176.
    await textLayout(screen.getByTestId('definition'), [300, 300, 300, 300]);
    await textLayout(screen.getByText('History'), [200, 300, 300, 300]);

    expect(screen.getByTestId('word-tab-more')).toBeOnTheScreen();
    expect(screen.getByTestId('word-tab-clip')).toHaveStyle({ height: 168 });
    const fade = screen.getByTestId('word-tab-fade', { includeHiddenElements: true });
    expect(StyleSheet.flatten(fade.props['style'])).toMatchObject({
      top: 140,
      left: 200 - entryCardFrame.moreFade,
    });
  });
});

// Ticket #2207: «Детальніше» shows only when the clip really hides something.
describe("an Entry card's clamped tab that hides nothing", () => {
  it('shows every line whole with no More link and no fade', async () => {
    // Five lines, 4–144, all above the 176 the link and its air leave.
    await renderClamped({ last: 300, count: 5 });

    expect(screen.queryByTestId('word-tab-more')).toBeNull();
    // The clip takes the whole room, as nothing needs the link's line.
    expect(screen.getByTestId('word-tab-clip')).toHaveStyle({ height: 200 });
    expect(screen.queryByTestId('word-tab-fade', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByTestId('lines')).toBeOnTheScreen();
  });

  it('offers the More link once a line runs under the cut', async () => {
    // Seven lines, the seventh 172–200 under the 176 left.
    await renderClamped({ last: 300, count: 7 });

    expect(screen.getByTestId('word-tab-more')).toBeOnTheScreen();
    expect(screen.getByTestId('word-tab-clip')).toHaveStyle({ height: 172 });
  });
});

// App pass 07.12: B-24, B-30, B-19.
describe("an Entry card's clamped tab at its limits", () => {
  it('keeps its whole lines when its screen comes back from behind another tab (B-24)', async () => {
    // A screen behind another tab is hidden in React Activity: its effects run again on its
    // return with no new text layout.
    const screenIn = (mode: 'visible' | 'hidden') => (tabs: ReactNode) => (
      <Activity mode={mode}>{tabs}</Activity>
    );
    await renderClamped({ last: 300, count: 7, around: screenIn('visible') });
    expect(screen.getByTestId('word-tab-clip')).toHaveStyle({ height: 172 });

    await screen.rerender(clampedTree(false, screenIn('hidden')));
    await screen.rerender(clampedTree(false, screenIn('visible')));

    expect(screen.getByTestId('word-tab-clip')).toHaveStyle({ height: 172 });
    expect(screen.getByTestId('word-tab-more')).toBeOnTheScreen();
  });

  it('opens into its scroll at once, with no link, when the clamp would show one line at most (B-30)', async () => {
    // A room of 60 leaves 60 − 16 − 8 = 36 over the link: one line, 4–32.
    await renderClamped({ last: 300, count: 7, room: 60 });

    expect(screen.getByTestId('word-tab-scroll')).toBeOnTheScreen();
    expect(screen.queryByTestId('word-tab-more')).toBeNull();
    expect(screen.queryByTestId('word-tab-less')).toBeNull();
    expect(screen.queryByTestId('word-tab-clip')).toBeNull();
  });

  it('fades the foot of the opened scroll over a photo to its scrim and out again, with no edge', async () => {
    const brightest = 0.85;
    await renderClamped({
      last: 300,
      around: (tabs) => <FeedGround photo={{ source: 7, brightest }}>{tabs}</FeedGround>,
    });
    await fireEvent.press(screen.getByTestId('word-tab-more'));
    const scroll = screen.getByTestId('word-tab-scroll');
    await fireEvent(scroll, 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 358, height: 176 } },
    });
    await fireEvent(scroll, 'contentSizeChange', 358, 284);

    const sign = screen.getByTestId('word-tab-scroll-more', { includeHiddenElements: true });
    const [gradient] = sign.queryAll((node) => Array.isArray(node.props['gradient']));
    // Each stop is an offset and a colour, whose first byte is how strong it is.
    const [, from = 0, , at = 0, , to = 0] = (gradient?.props['gradient'] ?? []) as number[];
    const { text } = photoScrim(coreTokens.colors.dark, brightest);
    expect(from >>> 24).toBe(0);
    expect((at >>> 24) / 255).toBeCloseTo(text, 2);
    expect(to >>> 24).toBe(0);
  });

  it('shows a sign at the foot of the opened scroll while more of it lies below (B-19)', async () => {
    await renderClamped({ last: 300 });
    await fireEvent.press(screen.getByTestId('word-tab-more'));
    const scroll = screen.getByTestId('word-tab-scroll');
    await fireEvent(scroll, 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 358, height: 176 } },
    });
    await fireEvent(scroll, 'contentSizeChange', 358, 284);
    const sign = () =>
      screen.queryByTestId('word-tab-scroll-more', { includeHiddenElements: true });
    expect(sign()).toBeOnTheScreen();

    await fireEvent(scroll, 'scrollEndDrag', {
      nativeEvent: {
        contentOffset: { x: 0, y: 108 },
        layoutMeasurement: { width: 358, height: 176 },
      },
    });
    expect(sign()).toBeNull();
  });
});

// Owner's phone, «Осавул»: the quote's closing mark drew a line taller than its box, from over
// the quote's last line to under the next Example, so no cut fell under the quote and the tab
// stopped at its fifth line with half the room empty.
describe("an Entry card's clamped tab under a quote's closing mark", () => {
  it('shows the whole quote with its closing mark before More, never cutting above the mark', async () => {
    // Where each part sits in the content: the quote's five lines of 27 from 39 down to 174, the
    // closing mark's box (26) from 191, its glyph drawn on a line of 67 from 17 over the box, and
    // the next Example from 231, its lines 231–259 and 259–287.
    const places: Record<string, readonly [number, number]> = {
      quote: [0, 39],
      'close-mark-box': [0, 191],
      'close-mark': [300, 174],
      next: [0, 231],
    };
    jest
      .spyOn(Text.prototype as ComponentRef<typeof Text>, 'measureLayout')
      .mockImplementation(function (this: { props?: { testID?: string } }, _content, done) {
        const [left, top] = places[this.props?.testID ?? ''] ?? [0, 0];
        done(left, top, 300, 28);
      });
    await render(
      <GestureHandlerRootView>
        <EditionProvider
          edition={{ locale: 'en' }}
          strings={testStrings({
            wordCard: { tabMore: 'More', tabLess: 'Less', example: '«{text}»' },
          })}
        >
          <CardGroundContext value={ground}>
            <CardTabs testID="word" tabs={tabs} nameOf={(tab) => names[tab.key]}>
              {() => (
                <>
                  <WholeLinesText testID="quote">Quote</WholeLinesText>
                  <ExampleMark testID="close-mark" edge="close" />
                  <WholeLinesText testID="next">Next</WholeLinesText>
                </>
              )}
            </CardTabs>
          </CardGroundContext>
        </EditionProvider>
      </GestureHandlerRootView>,
    );
    const layout = async (testID: string, height: number) => {
      await fireEvent(screen.getByTestId(testID, { includeHiddenElements: true }), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 358, height } },
      });
    };
    const textLayout = async (testID: string, lines: readonly (readonly [number, number])[]) => {
      await fireEvent(screen.getByTestId(testID, { includeHiddenElements: true }), 'textLayout', {
        nativeEvent: { lines: lines.map(([y, height]) => ({ x: 0, y, width: 40, height })) },
      });
    };
    // A room of 270 leaves 270 − 16 − 8 = 246 over the link: room for the quote and its mark, not
    // for the next Example's first line.
    await layout('word-tab-panel', 270);
    for (let size = 0; size < 4; size++) await layout('word-tab-content', 2000);
    await layout('word-tab-more', 16);
    // The device lays out every part, the mark's box and its glyph's one line included.
    await textLayout(
      'quote',
      [0, 27, 54, 81, 108].map((y) => [y, 27] as const),
    );
    await layout('close-mark-box', typeRoles.exampleMark.lineHeight);
    await textLayout('close-mark', [[0, 67]]);
    await textLayout('next', [
      [0, 28],
      [28, 28],
    ]);

    expect(screen.getByTestId('word-tab-more')).toBeOnTheScreen();
    // The cut falls under the mark's box and the glyph hanging under it, above the next Example.
    // The glyph stands on the font's baseline, 0.995 em under its line's top, which rises
    // (1.24 − 0.6) / 2 em over the box: it hangs that far under the box's 26.
    const { size, lineHeight } = typeRoles.exampleMark;
    const hang = ((0.6 - 1.24) * size) / 2 + 0.995 * size - lineHeight;
    expect(StyleSheet.flatten(screen.getByTestId('word-tab-clip').props['style'])).toMatchObject({
      height: expect.closeTo(191 + lineHeight + hang, 3),
    });
    // Still above the next Example's first line, at 231.
    expect(191 + lineHeight + hang).toBeLessThanOrEqual(231);
    // The mark ends what shows, so no line fades.
    expect(screen.queryByTestId('word-tab-fade', { includeHiddenElements: true })).toBeNull();
  });
});

// Owner 27.12 (19): on «Сховати» and on another tab the headwords were gone for a frame.
describe("an Entry card's headwords as its content is drawn anew", () => {
  const hidden = { includeHiddenElements: true };
  type Drawn = ReturnType<typeof screen.getByTestId>;

  /** Whether `node` is drawn: neither it nor anything around it is clear. */
  const drawn = (node: Drawn): boolean => {
    for (let at: Drawn | null = node; at !== null; at = at.parent) {
      const style: unknown = StyleSheet.flatten(at.props['style']);
      if (typeof style === 'object' && style !== null && 'opacity' in style && style.opacity === 0)
        return false;
    }
    return true;
  };
  /** The headwords the reader sees now, each as many times as it is drawn. */
  const seen = () =>
    Object.values(names).flatMap((name) =>
      screen
        .queryAllByTestId(`headword-${name}`, hidden)
        .filter(drawn)
        .map(() => name),
    );
  const layout = async (testID: string, height: number) => {
    await fireEvent(screen.getByTestId(testID, hidden), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 358, height } },
    });
  };
  /** Lays out and measures the newest headword `name`, as the device does after it is drawn. */
  const measure = async (name: string) => {
    const word = screen.getAllByTestId(`headword-${name}`, hidden).at(-1);
    const words = screen.getAllByTestId(`headword-${name}-words`, hidden).at(-1);
    if (word?.parent == null || words === undefined) throw new Error('No headword drawn');
    await layOutRoom(word.parent, 300);
    await measureLines(words, [80]);
  };

  async function renderHeadwords(contentHeight: number) {
    await render(
      <GestureHandlerRootView>
        <EditionProvider
          edition={{ locale: 'en' }}
          strings={testStrings({ wordCard: { tabMore: 'More', tabLess: 'Less' } })}
        >
          <CardTabs testID="word" tabs={tabs} nameOf={(tab) => names[tab.key]}>
            {(tab) => (
              <WholeWordsText
                testID={`headword-${names[tab.key]}`}
                text={names[tab.key]}
                typeRole="synonymMember"
                style={typeStyle('synonymMember', coreTokens)}
              />
            )}
          </CardTabs>
        </EditionProvider>
      </GestureHandlerRootView>,
    );
    await layout('word-tab-panel', 200);
    for (let size = 0; size < 4; size++) await layout('word-tab-content', contentHeight);
    await measure('Essence');
  }

  it('keeps the tab left in sight until the new one is measured, then shows the new one alone', async () => {
    await renderHeadwords(150);
    expect(seen()).toEqual(['Essence']);

    await fireEvent.press(screen.getByTestId('word-tab-example'));
    expect(seen()).toEqual(['Essence']);
    expect(screen.getByTestId('word-tab-example')).toHaveProp(
      'accessibilityState',
      expect.objectContaining({ selected: true }),
    );
    // VoiceOver already reads the new tab, not the one left.
    expect(screen.queryByTestId('headword-Essence')).toBeNull();
    await layout('word-tab-panel', 200);
    await layout('word-tab-content', 150);
    expect(seen()).toEqual(['Essence']);
    await measure('Example');

    expect(seen()).toEqual(['Example']);
    expect(screen.queryByTestId('headword-Essence', hidden)).toBeNull();
  });

  it('shows a tab tapped back at once, and goes past one never measured', async () => {
    await renderHeadwords(150);

    await fireEvent.press(screen.getByTestId('word-tab-example'));
    await fireEvent.press(screen.getByTestId('word-tab-history'));
    expect(seen()).toEqual(['Essence']);
    await fireEvent.press(screen.getByTestId('word-tab-essence'));

    expect(seen()).toEqual(['Essence']);
    expect(screen.getByTestId('headword-Essence')).toBeOnTheScreen();
    expect(screen.queryByTestId('headword-Word history', hidden)).toBeNull();
  });

  // The page keeps one scroll: a second one mounted under the first took its place in the pager.
  it('draws no scroll of a coming tab until the tab left is gone', async () => {
    await renderHeadwords(2000);
    await layout('word-tab-more', 16);
    await fireEvent.press(screen.getByTestId('word-tab-more'));
    await fireEvent.press(screen.getByTestId('word-tab-example'));
    await layout('word-tab-panel', 10);
    for (let size = 0; size < 4; size++) await layout('word-tab-content', 2000);
    expect(screen.queryAllByTestId(/-tab-scroll$/, hidden)).toHaveLength(1);
    expect(seen()).toEqual(['Essence']);
    await measure('Example');

    expect(seen()).toEqual(['Example']);
    expect(screen.queryByTestId('word-left-tab-scroll', hidden)).toBeNull();
  });

  // On the SE at the largest text the first row is taller than the room over the link: the clip
  // was cut to nothing until the scroll that opens by itself had measured itself.
  it('shows a tab that opens by itself in its whole room until its scroll is measured', async () => {
    jest
      .spyOn(Text.prototype as ComponentRef<typeof Text>, 'measureLayout')
      .mockImplementation((_content, done) => {
        done(0, 0, 300, 50);
      });
    await renderHeadwords(150);
    await fireEvent.press(screen.getByTestId('word-tab-example'));
    await layout('word-tab-panel', 60);
    for (let size = 0; size < 4; size++) await layout('word-tab-content', 2000);
    await layout('word-tab-more', 16);
    await fireEvent(screen.getByTestId('headword-Example', hidden), 'textLayout', {
      nativeEvent: { lines: [{ x: 0, y: 0, width: 80, height: 50 }] },
    });
    await measure('Example');

    // The tab left is gone, and the scroll is drawn but not measured yet.
    expect(screen.queryByTestId('headword-Essence', hidden)).toBeNull();
    expect(screen.getByTestId('word-tab-scroll', hidden)).toBeTruthy();
    expect(seen()).toEqual(['Example']);
    const clip = screen
      .getAllByTestId('headword-Example', hidden)
      .filter(drawn)
      .map((node) => {
        for (let at: Drawn | null = node; at !== null; at = at.parent) {
          const style: unknown = StyleSheet.flatten(at.props['style']);
          if (typeof style === 'object' && style !== null && 'overflow' in style)
            return 'height' in style ? style.height : undefined;
        }
        return undefined;
      });
    expect(clip).toEqual([60]);
  });

  it('keeps the headwords in sight on More and on Less', async () => {
    await renderHeadwords(2000);
    await layout('word-tab-more', 16);
    expect(seen()).toEqual(['Essence']);

    await fireEvent.press(screen.getByTestId('word-tab-more'));
    expect(seen()).toEqual(['Essence']);
    await layout('word-tab-content', 2000);
    expect(seen()).toEqual(['Essence']);
    await measure('Essence');
    expect(seen()).toEqual(['Essence']);
    // VoiceOver finds the opened tab's words alone.
    expect(within(screen.getByTestId('word-tab-scroll')).getByTestId('headword-Essence')).toBe(
      screen.getByTestId('headword-Essence'),
    );

    await fireEvent.press(screen.getByTestId('word-tab-less'));
    expect(seen()).toEqual(['Essence']);
    expect(screen.getByTestId('headword-Essence')).toBeOnTheScreen();
  });
});

describe("an Entry card's Source tab", () => {
  it('comes last and names each source on its own line, with no prefix', async () => {
    await renderTabs(['A dictionary', 'A style guide']);

    const tablist = screen.getByTestId('word-tab-essence').parent;
    const last = tablist?.children.at(-1);
    expect(last).toBe(screen.getByTestId('word-tab-source'));
    expect(screen.getByTestId('word-tab-source')).toHaveProp('accessibilityLabel', 'Source');

    await fireEvent.press(screen.getByTestId('word-tab-source'));

    expect(screen.queryByText('Essence content')).toBeNull();
    expect(screen.getByTestId('word-source-0')).toHaveTextContent('A dictionary', { exact: true });
    expect(screen.getByTestId('word-source-1')).toHaveTextContent('A style guide', { exact: true });
  });

  it("is not there when the only source is the Edition's own editing", async () => {
    await renderTabs(['Our own editing']);
    expect(screen.queryByTestId('word-tab-source')).toBeNull();
    expect(screen.getByTestId('word-tab-essence')).toBeTruthy();
  });

  it("leaves the Edition's own editing out of the sources it names", async () => {
    await renderTabs(['Our own editing', 'A dictionary']);

    await fireEvent.press(screen.getByTestId('word-tab-source'));

    expect(screen.getByTestId('word-source-0')).toHaveTextContent('A dictionary', { exact: true });
    expect(screen.queryByTestId('word-source-1')).toBeNull();
  });

  it('is not there without sources', async () => {
    await renderTabs([]);
    expect(screen.getByTestId('word-tab-essence')).toBeOnTheScreen();
    expect(screen.queryByTestId('word-tab-source')).toBeNull();
  });

  it('is not there when the card is given no sources (the switch is off)', async () => {
    await renderTabs();
    expect(screen.getByTestId('word-tab-essence')).toBeOnTheScreen();
    expect(screen.queryByTestId('word-tab-source')).toBeNull();
  });

  it('gives a card of one tab a tab bar of two', async () => {
    await render(
      <EditionProvider
        edition={{ locale: 'en' }}
        strings={testStrings({ wordCard: { tabSource: 'Source' } })}
      >
        <CardTabs
          testID="tip"
          tabs={[{ key: 'rule' }]}
          nameOf={() => 'Rule'}
          sources={['A dictionary']}
        >
          {() => <Text>Rule content</Text>}
        </CardTabs>
      </EditionProvider>,
    );
    expect(screen.getByTestId('tip-tab-rule')).toBeOnTheScreen();
    expect(screen.getByTestId('tip-tab-source')).toBeOnTheScreen();
  });
});

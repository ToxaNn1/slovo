import type { Haptics } from '@slovo/core';
import {
  EditionProvider,
  FeedGround,
  HapticsProvider,
  UndoToastProvider,
  useOverCardFrameRef,
  useUndoToast,
  VerticalPager,
  type ToastContent,
  type VerticalPagerHandle,
} from '@slovo/ui';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef, useEffect, type ComponentRef } from 'react';
import { AccessibilityInfo, Platform, Pressable, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { getAnimatedStyle } from 'react-native-reanimated';
import { SafeAreaFrameContext, SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { testStrings } from '../test-strings';
import { coreTokens, roleSize, space } from '../tokens';
import { layOutRoom, measureLines } from './text-fit.testing';
import { widthScale } from './TextFit';
import { useToastFloorRef } from './UndoToast';

const haptics: Haptics = {
  selection: jest.fn(),
  impactLight: jest.fn(),
  impactMedium: jest.fn(),
  success: jest.fn(),
  warning: jest.fn(),
};

/** Opens a toast with the message, and an undo when it has `onUndo`. */
function Opener({
  message,
  onUndo,
  brief,
}: {
  message: string;
  onUndo?: () => void;
  brief?: true;
}) {
  const show = useUndoToast();
  return (
    <Pressable
      testID={`open-${message}`}
      onPress={() => {
        show(
          onUndo !== undefined
            ? { message, undoLabel: 'Undo', onUndo }
            : brief === undefined
              ? { message }
              : { message, brief },
        );
      }}
    >
      <Text>{message}</Text>
    </Pressable>
  );
}

async function renderOpeners(
  ...openers: readonly { message: string; onUndo?: () => void; brief?: true }[]
) {
  await render(
    <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
      <UndoToastProvider>
        {openers.map((opener) => (
          <Opener key={opener.message} {...opener} />
        ))}
      </UndoToastProvider>
    </EditionProvider>,
  );
}

async function passTime(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

/** Where the toast is: how far left of its place, and how opaque. */
function toastNow(): { left: number; opacity: number } {
  const style = getAnimatedStyle(screen.getByTestId('undo-toast')) as {
    transform?: { translateX?: number }[];
    opacity?: number;
  };
  return { left: -(style.transform?.[0]?.translateX ?? 0), opacity: style.opacity ?? 1 };
}

/** How many wedges are drawn under `node`. */
function wedgesIn(node: ReturnType<typeof screen.getByTestId>): number {
  return node.children.reduce(
    (count, child) => (typeof child === 'string' ? count : count + wedgesIn(child)),
    node.type === 'RNSVGSvgView' ? 1 : 0,
  );
}

function reduceMotion(on: boolean) {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(on);
}

describe('UndoToast', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("raised by an Entry card's action spans the card just above the tab bar", async () => {
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <UndoToastProvider>
          <GestureHandlerRootView>
            <HapticsProvider haptics={haptics}>
              <VerticalPager
                testID="pager"
                items={['entry']}
                renderPage={() => <Opener message="Marked" onUndo={jest.fn()} />}
              />
            </HapticsProvider>
          </GestureHandlerRootView>
          <Opener message="Folded" onUndo={jest.fn()} />
        </UndoToastProvider>
      </EditionProvider>,
    );
    await fireEvent(screen.getByTestId('pager'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 800 } },
    });

    await fireEvent.press(screen.getByTestId('open-Marked'));
    // The card's own inset on its page, from edge to edge of its outline,
    // just above the tab bar (owner, 09.12).
    expect(screen.getByTestId('undo-toast')).toHaveStyle({
      left: space[3],
      right: space[3],
      bottom: space[2],
    });

    // Review 1128 (5): a page with no card, as the Weekly Recap's, keeps the usual place.
    await fireEvent.press(screen.getByTestId('open-Folded'));
    expect(screen.getByTestId('undo-toast-message')).toHaveTextContent('Folded');
    expect(screen.getByTestId('undo-toast')).toHaveStyle({
      left: space[3] + 2,
      right: space[3] + 2,
      bottom: space[8] + space[2],
    });
  });

  it("raised by an Entry card's side swipe that lands on a Quick Question spans it just above the tab bar, never over its top", async () => {
    // Jest measures no view, and its views share one measureLayout: the question's card
    // sits 12 in and 100 down its screen; its options run down to its foot (owner, 09.12).
    jest
      .spyOn(Text.prototype as ComponentRef<typeof Text>, 'measureLayout')
      .mockImplementation(function (this: { props?: { testID?: string } }, _host, done) {
        if (this.props?.testID === 'question-card') done(12, 100, 366, 600);
      });
    const pager = createRef<VerticalPagerHandle>();
    /** The Entry card's own way to raise a toast, kept for the test to call once the pager has turned. */
    const entry: { show?: (toast: ToastContent) => void } = {};
    /** A card without a tab bar, as the Quick Question's. */
    function QuestionCard() {
      return (
        <View ref={useOverCardFrameRef()} testID="question-card">
          <Text>Remember yesterday?</Text>
        </View>
      );
    }
    function EntryPage() {
      const show = useUndoToast();
      useEffect(() => {
        entry.show = show;
      }, [show]);
      return <Text>Entry</Text>;
    }
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <GestureHandlerRootView>
          <HapticsProvider haptics={haptics}>
            <UndoToastProvider>
              <VerticalPager
                ref={pager}
                testID="pager"
                items={['entry', 'question']}
                initialIndex={0}
                renderPage={(page) => (page === 'entry' ? <EntryPage /> : <QuestionCard />)}
              />
            </UndoToastProvider>
          </HapticsProvider>
        </GestureHandlerRootView>
      </EditionProvider>,
    );
    const layout = { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 800 } } };
    await fireEvent(screen.getByTestId('undo-toast-screen'), 'layout', layout);
    await fireEvent(screen.getByTestId('pager'), 'layout', layout);

    // The swiped card's toast comes once the pager stands on the Quick Question.
    await act(async () => {
      pager.current?.showPage(1);
      await Promise.resolve();
    });
    await act(async () => {
      entry.show?.({ message: 'Marked', undoLabel: 'Undo', onUndo: jest.fn() });
      await Promise.resolve();
    });

    // The card's width, just above the tab bar, as on an Entry card.
    expect(screen.getByTestId('undo-toast')).toHaveStyle({
      left: 12,
      width: 366,
      bottom: space[2],
    });
    expect(screen.getByTestId('undo-toast')).not.toHaveStyle({ top: 100 + space[2] });
  });

  it.each([
    [
      'over a Feed Background stands above the tabs of the card',
      { source: 7, brightest: 0.8 },
      800 - 756 + space[2],
    ],
    ['over no photo keeps to the foot of the card', undefined, space[2]],
  ])('raised by a card with tabs %s', async (_name, photo, bottom) => {
    // Jest measures no view, and its views share one measureLayout: the card fills an 800 high
    // screen, its tabs the last 44 of it.
    jest
      .spyOn(Text.prototype as ComponentRef<typeof Text>, 'measureLayout')
      .mockImplementation(function (this: { props?: { testID?: string } }, _host, done) {
        if (this.props?.testID === 'card') done(12, 0, 366, 800);
        if (this.props?.testID === 'tabs') done(12, 756, 366, 44);
      });
    function TabbedCard() {
      return (
        <View ref={useOverCardFrameRef()} testID="card">
          <Opener message="Marked" onUndo={jest.fn()} />
          <View ref={useToastFloorRef()} testID="tabs" />
        </View>
      );
    }
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <GestureHandlerRootView>
          <HapticsProvider haptics={haptics}>
            <FeedGround photo={photo}>
              <UndoToastProvider>
                <VerticalPager testID="pager" items={['entry']} renderPage={() => <TabbedCard />} />
              </UndoToastProvider>
            </FeedGround>
          </HapticsProvider>
        </GestureHandlerRootView>
      </EditionProvider>,
    );
    const layout = { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 800 } } };
    await fireEvent(screen.getByTestId('undo-toast-screen'), 'layout', layout);
    await fireEvent(screen.getByTestId('pager'), 'layout', layout);

    await fireEvent.press(screen.getByTestId('open-Marked'));

    expect(screen.getByTestId('undo-toast')).toHaveStyle({ left: 12, width: 366, bottom });
  });

  it('goes once the pager turns from the card it was raised over', async () => {
    const pager = createRef<VerticalPagerHandle>();
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <GestureHandlerRootView>
          <HapticsProvider haptics={haptics}>
            <UndoToastProvider>
              <VerticalPager
                ref={pager}
                testID="pager"
                items={['entry', 'next']}
                renderPage={(page) => <Opener message={page} onUndo={jest.fn()} />}
              />
            </UndoToastProvider>
          </HapticsProvider>
        </GestureHandlerRootView>
      </EditionProvider>,
    );
    await fireEvent(screen.getByTestId('pager'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 800 } },
    });
    await fireEvent.press(screen.getByTestId('open-entry'));
    expect(screen.getByTestId('undo-toast')).toBeTruthy();

    await act(async () => {
      pager.current?.turnTo(1);
      await Promise.resolve();
    });

    expect(screen.queryByTestId('undo-toast')).toBeNull();
  });

  it("raised by an Entry card's side swipe that lands on a page with no card spans the card it came from, at the foot of the page even over a Feed Background", async () => {
    // Jest measures no view: the Entry card sits 12 in and 100 down its screen, its tabs at its foot.
    jest
      .spyOn(Text.prototype as ComponentRef<typeof Text>, 'measureLayout')
      .mockImplementation(function (this: { props?: { testID?: string } }, _host, done) {
        if (this.props?.testID === 'entry-card') done(12, 100, 366, 600);
        if (this.props?.testID === 'tabs') done(12, 656, 366, 44);
      });
    const pager = createRef<VerticalPagerHandle>();
    const entry: { show?: (toast: ToastContent) => void } = {};
    function EntryPage() {
      const show = useUndoToast();
      useEffect(() => {
        entry.show = show;
      }, [show]);
      return (
        <View ref={useOverCardFrameRef()} testID="entry-card">
          <Text>Entry</Text>
          <View ref={useToastFloorRef()} testID="tabs" />
        </View>
      );
    }
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <GestureHandlerRootView>
          <HapticsProvider haptics={haptics}>
            <FeedGround photo={{ source: 7, brightest: 0.8 }}>
              <UndoToastProvider>
                <VerticalPager
                  ref={pager}
                  testID="pager"
                  items={['entry', 'end']}
                  renderPage={(page) => (page === 'entry' ? <EntryPage /> : <Text>The end</Text>)}
                />
              </UndoToastProvider>
            </FeedGround>
          </HapticsProvider>
        </GestureHandlerRootView>
      </EditionProvider>,
    );
    const layout = { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 800 } } };
    await fireEvent(screen.getByTestId('undo-toast-screen'), 'layout', layout);
    await fireEvent(screen.getByTestId('pager'), 'layout', layout);

    await act(async () => {
      pager.current?.showPage(1);
      await Promise.resolve();
    });
    await act(async () => {
      entry.show?.({ message: 'Marked', undoLabel: 'Undo', onUndo: jest.fn() });
      await Promise.resolve();
    });

    expect(screen.getByTestId('undo-toast')).toHaveStyle({
      left: 12,
      width: 366,
      bottom: space[2],
    });
  });

  it('shrinks a long stressed Word to its line rather than break inside it (QA 10.12)', async () => {
    // QA 10.12: on the iPhone SE a long stressed Word in «» broke mid-word before its last letter.
    const message = '«magnani\u0301mity» hidden';
    await renderOpeners({ message, onUndo: jest.fn() });
    await fireEvent.press(screen.getByTestId(`open-${message}`));

    const shown = screen.getByTestId('undo-toast-message');
    const line = shown.parent;
    if (line === null) throw new Error('The message has no line around it');
    await layOutRoom(line, 100);
    await measureLines(
      screen.getByTestId('undo-toast-message-words', { includeHiddenElements: true }),
      [150, 80],
    );

    expect(shown).toHaveStyle({ fontSize: roleSize('toast').fontSize * widthScale(100, 150) });
    expect(shown).toHaveTextContent(message);
    expect(screen.getByLabelText(message)).toBeOnTheScreen();
  });

  // Owner 27.12 (2): the slanted end was drawn about half as tall as the toast.
  it('is one plate with every corner round and nothing drawn at its end', async () => {
    await renderOpeners({ message: 'Hidden', onUndo: jest.fn() });
    await fireEvent.press(screen.getByTestId('open-Hidden'));

    const face = screen.getByTestId('toast-face');
    expect(face).toHaveStyle({
      backgroundColor: coreTokens.colors.light.ink,
      borderRadius: coreTokens.radii.chip + space[1],
    });
    // The red mark before the message is the only wedge left.
    expect(wedgesIn(face)).toBe(1);
  });

  it('undoes what just happened and closes', async () => {
    const onUndo = jest.fn();
    await renderOpeners({ message: 'Hidden', onUndo });

    await fireEvent.press(screen.getByTestId('open-Hidden'));
    expect(screen.getByTestId('undo-toast-message')).toHaveTextContent('Hidden');
    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));

    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('undo-toast')).toBeNull();
  });

  it('slides in from the left and stays shown', async () => {
    reduceMotion(false);
    await renderOpeners({ message: 'Hidden', onUndo: jest.fn() });

    await fireEvent.press(screen.getByTestId('open-Hidden'));
    await passTime(0);
    expect(toastNow().left).toBeGreaterThan(0);
    await passTime(1000);

    expect(toastNow()).toEqual({ left: 0, opacity: 1 });
    await passTime(4000);
    await passTime(700);
    expect(screen.queryByTestId('undo-toast')).toBeNull();
  });

  it('fades in place under Reduce Motion, and still leaves after 4 s', async () => {
    reduceMotion(true);
    await renderOpeners({ message: 'Hidden', onUndo: jest.fn() });

    await fireEvent.press(screen.getByTestId('open-Hidden'));
    await passTime(0);
    expect(toastNow()).toEqual({ left: 0, opacity: 0 });
    await passTime(1000);

    expect(toastNow()).toEqual({ left: 0, opacity: 1 });
    await passTime(4000);
    await passTime(700);
    expect(screen.queryByTestId('undo-toast')).toBeNull();
  });

  it('fades away after 4 s and holds its place 0.7 s, its undo still live', async () => {
    reduceMotion(false);
    await renderOpeners({ message: 'Hidden', onUndo: jest.fn() });

    await fireEvent.press(screen.getByTestId('open-Hidden'));
    await passTime(4000);
    expect(screen.getByRole('button', { name: 'Undo' })).toBeOnTheScreen();
    await passTime(400);
    expect(toastNow()).toEqual({ left: 0, opacity: 0 });
    await passTime(299);
    expect(screen.queryByTestId('undo-toast')).not.toBeNull();
    await passTime(1);

    expect(screen.queryByTestId('undo-toast')).toBeNull();
  });

  it('still undoes on a late tap while it fades away', async () => {
    const onUndo = jest.fn();
    await renderOpeners({ message: 'Hidden', onUndo });

    await fireEvent.press(screen.getByTestId('open-Hidden'));
    await passTime(4200);
    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));

    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('undo-toast')).toBeNull();
  });

  it('waits for a finger held on its undo, and undoes when it lifts', async () => {
    const onUndo = jest.fn();
    await renderOpeners({ message: 'Hidden', onUndo });

    await fireEvent.press(screen.getByTestId('open-Hidden'));
    await passTime(3900);
    const undo = screen.getByRole('button', { name: 'Undo' });
    await fireEvent(undo, 'pressIn');
    await passTime(100);
    await passTime(5000);
    expect(screen.getByRole('button', { name: 'Undo' })).toBeOnTheScreen();
    await fireEvent(undo, 'pressOut');
    await fireEvent.press(undo);

    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('undo-toast')).toBeNull();
  });

  it('leaves once a finger held on its undo slides off and lifts', async () => {
    const onUndo = jest.fn();
    await renderOpeners({ message: 'Hidden', onUndo });

    await fireEvent.press(screen.getByTestId('open-Hidden'));
    await passTime(3900);
    const undo = screen.getByRole('button', { name: 'Undo' });
    await fireEvent(undo, 'pressIn');
    await passTime(100);
    await passTime(5000);
    await fireEvent(undo, 'pressOut');
    await passTime(0);

    expect(onUndo).not.toHaveBeenCalled();
    expect(screen.queryByTestId('undo-toast')).toBeNull();
  });

  it('still comes in and leaves on time when the screen reader check fails', async () => {
    jest
      .spyOn(AccessibilityInfo, 'isScreenReaderEnabled')
      .mockRejectedValue(new Error('no answer'));
    await renderOpeners({ message: 'Hidden', onUndo: jest.fn() });

    await fireEvent.press(screen.getByTestId('open-Hidden'));
    await passTime(1000);
    expect(toastNow()).toEqual({ left: 0, opacity: 1 });
    await passTime(3000);
    await passTime(700);

    expect(screen.queryByTestId('undo-toast')).toBeNull();
  });

  it('leaves no timer behind when its screen goes away', async () => {
    await renderOpeners({ message: 'Hidden', onUndo: jest.fn() });

    await fireEvent.press(screen.getByTestId('open-Hidden'));
    await passTime(1000);
    await screen.unmount();
    // React Native's own short timers of the unmount run out; the toast's 3 s left must not stay.
    await passTime(1000);

    expect(jest.getTimerCount()).toBe(0);
  });

  it('takes the place of the toast before it', async () => {
    await renderOpeners(
      { message: 'Hidden', onUndo: jest.fn() },
      { message: 'Deleted', onUndo: jest.fn() },
    );

    await fireEvent.press(screen.getByTestId('open-Hidden'));
    await fireEvent.press(screen.getByTestId('open-Deleted'));

    expect(screen.getAllByTestId('undo-toast')).toHaveLength(1);
    expect(screen.getByTestId('undo-toast-message')).toHaveTextContent('Deleted');
  });

  it('stays with VoiceOver on until the reader dismisses it', async () => {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
    await renderOpeners({ message: 'Hidden', onUndo: jest.fn() });

    await fireEvent.press(screen.getByTestId('open-Hidden'));
    await passTime(10_000);
    expect(screen.queryByTestId('undo-toast')).not.toBeNull();
    await fireEvent(screen.getByTestId('undo-toast'), 'accessibilityEscape');

    expect(screen.queryByTestId('undo-toast')).toBeNull();
  });

  it('leaves by itself with TalkBack, which has no gesture to close it, after time to reach undo', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
    await renderOpeners({ message: 'Hidden', onUndo: jest.fn() });

    await fireEvent.press(screen.getByTestId('open-Hidden'));
    await passTime(14_000);
    expect(screen.queryByTestId('undo-toast')).not.toBeNull();
    await passTime(1000);
    await passTime(700);

    expect(screen.queryByTestId('undo-toast')).toBeNull();
  });

  it.each([
    { os: 'android', bar: 48, foot: 800, over: 'screen', bottom: 56 },
    { os: 'android', bar: 24, foot: 800, over: 'screen', bottom: 40 },
    // The screen ends above the tab bar, which stands over the three buttons.
    { os: 'android', bar: 48, foot: 690, over: 'screen', bottom: 40 },
    { os: 'android', bar: 48, foot: 800, over: 'card', bottom: 56 },
    { os: 'android', bar: 48, foot: 690, over: 'card', bottom: 8 },
    { os: 'ios', bar: 34, foot: 800, over: 'screen', bottom: 40 },
    { os: 'ios', bar: 34, foot: 800, over: 'card', bottom: 8 },
  ] as const)(
    'stands $bottom from the foot of a $over at $foot of 800 on $os with a bar $bar high',
    async ({ os, bar, foot, over, bottom }) => {
      jest.replaceProperty(Platform, 'OS', os);
      jest
        .spyOn(Text.prototype as ComponentRef<typeof Text>, 'measureInWindow')
        .mockImplementation((measured) => {
          measured(0, 0, 360, foot);
        });
      // The card fills the screen's width; it names no bar of its own.
      jest
        .spyOn(Text.prototype as ComponentRef<typeof Text>, 'measureLayout')
        .mockImplementation((_host, measured) => {
          measured(0, 0, 360, foot);
        });
      function Card() {
        return (
          <View ref={useOverCardFrameRef()}>
            <Opener message="Thanks" />
          </View>
        );
      }
      await render(
        <SafeAreaFrameContext value={{ x: 0, y: 0, width: 360, height: 800 }}>
          <SafeAreaInsetsContext value={{ top: 0, left: 0, right: 0, bottom: bar }}>
            <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
              <UndoToastProvider>
                {over === 'card' ? (
                  <GestureHandlerRootView>
                    <HapticsProvider haptics={haptics}>
                      <VerticalPager testID="pager" items={['entry']} renderPage={() => <Card />} />
                    </HapticsProvider>
                  </GestureHandlerRootView>
                ) : (
                  <Opener message="Thanks" />
                )}
              </UndoToastProvider>
            </EditionProvider>
          </SafeAreaInsetsContext>
        </SafeAreaFrameContext>,
      );
      if (over === 'card')
        await fireEvent(screen.getByTestId('pager'), 'layout', {
          nativeEvent: { layout: { x: 0, y: 0, width: 360, height: foot } },
        });
      await fireEvent.press(screen.getByTestId('open-Thanks'));

      expect(screen.getByTestId('undo-toast')).toHaveStyle({ bottom });
    },
  );

  it('says a message with no undo and leaves after 4 s', async () => {
    await renderOpeners({ message: 'Thanks' });

    await fireEvent.press(screen.getByTestId('open-Thanks'));
    expect(screen.getByTestId('undo-toast-message')).toHaveTextContent('Thanks');
    expect(screen.queryByRole('button')).toBeNull();
    await passTime(4000);
    await passTime(400);

    expect(screen.queryByTestId('undo-toast')).toBeNull();
  });

  // Owner 27.12 (24.2): a toast without a button was gone in one frame.
  it('fades away with no undo as one with it does, and holds no place after', async () => {
    reduceMotion(false);
    await renderOpeners({ message: 'Thanks' });

    await fireEvent.press(screen.getByTestId('open-Thanks'));
    await passTime(4000);
    expect(toastNow()).toEqual({ left: 0, opacity: 1 });
    await passTime(200);
    expect(toastNow().opacity).toBeGreaterThan(0);
    expect(toastNow().opacity).toBeLessThan(1);
    await passTime(200);

    expect(screen.queryByTestId('undo-toast')).toBeNull();
  });

  it('leaves after 2.2 s when its message is brief', async () => {
    await renderOpeners({ message: 'Marked', brief: true });

    await fireEvent.press(screen.getByTestId('open-Marked'));
    await passTime(2100);
    expect(screen.getByTestId('undo-toast-message')).toHaveTextContent('Marked');
    await passTime(100);
    expect(screen.queryByTestId('undo-toast')).not.toBeNull();
    await passTime(400);

    expect(screen.queryByTestId('undo-toast')).toBeNull();
  });

  it('leaves after 4 s with VoiceOver on when it has no undo to reach', async () => {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
    await renderOpeners({ message: 'Thanks' });

    await fireEvent.press(screen.getByTestId('open-Thanks'));
    await passTime(4000);
    expect(screen.queryByTestId('undo-toast')).not.toBeNull();
    await passTime(400);

    expect(screen.queryByTestId('undo-toast')).toBeNull();
  });
});

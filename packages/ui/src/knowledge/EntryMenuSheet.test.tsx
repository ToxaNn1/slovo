import { ConcealedProvider } from '../entries/self-check';
import {
  CornerActions,
  EditionProvider,
  EntryMenuSheet,
  ReduceMotionProvider,
  TokensProvider,
  type EntryMenuMarks,
} from '@slovo/ui';
import { STRESS_MARK, type KnowledgeMark } from '@slovo/core';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { testStrings } from '../test-strings';
import { coreTokens } from '../tokens';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const strings = testStrings({
  knowledge: {
    swipe: {
      menu: {
        open: 'More',
        marks: { known: 'Know', unknown: 'Don’t know', correctionKnown: 'I say it right' },
        clear: 'Clear mark',
        share: 'Share',
        hide: 'Hide',
        report: 'Report',
        pin: 'Pin to the widget',
        unpin: 'Unpin',
        close: 'Close',
      },
    },
  },
});

async function renderIn(children: ReactNode) {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        {children}
      </EditionProvider>
    </SafeAreaProvider>,
  );
}

function marksOf(mark: KnowledgeMark | undefined) {
  const onSet = jest.fn<(mark: KnowledgeMark) => void>();
  const onClear = jest.fn();
  const marks: EntryMenuMarks = { mark, onSet, onClear };
  return { marks, onSet, onClear };
}

function labels(): string[] {
  return screen.getAllByRole('button').map((button) => String(button.props['accessibilityLabel']));
}

/** The labels of the buttons VoiceOver reads as selected. */
function chosen(): string[] {
  return screen
    .queryAllByRole('button', { selected: true })
    .map((button) => String(button.props['accessibilityLabel']));
}

describe('EntryMenuSheet', () => {
  it('heads the sheet with the Entry and offers Know and Don’t know with no mark', async () => {
    const { marks, onSet } = marksOf(undefined);
    await renderIn(
      <EntryMenuSheet
        visible
        entryTitle="Lemma"
        entryKind="word"
        marks={marks}
        onClose={jest.fn()}
      />,
    );

    expect(screen.getByTestId('entry-menu-title')).toHaveTextContent('Lemma');
    expect(labels()).toEqual(['Don’t know', 'Know', 'Close']);
    expect(chosen()).toEqual([]);
    await fireEvent.press(screen.getByRole('button', { name: 'Don’t know' }));
    expect(onSet).toHaveBeenCalledWith('unknown');
  });

  it('says a Correction’s Know as already saying it right', async () => {
    const { marks, onSet } = marksOf(undefined);
    await renderIn(
      <EntryMenuSheet
        visible
        entryTitle="x"
        entryKind="correction"
        marks={marks}
        onClose={jest.fn()}
      />,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'I say it right' }));
    expect(onSet).toHaveBeenCalledWith('known');
  });

  it('shows a Known mark as chosen, changes it to Unknown, or clears it', async () => {
    const { marks, onSet, onClear } = marksOf('known');
    await renderIn(
      <EntryMenuSheet visible entryTitle="x" entryKind="word" marks={marks} onClose={jest.fn()} />,
    );

    expect(labels()).toEqual(['Don’t know', 'Know', 'Clear mark', 'Close']);
    expect(chosen()).toEqual(['Know']);
    await fireEvent.press(screen.getByRole('button', { name: 'Clear mark' }));
    expect(onClear).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Don’t know' }));
    expect(onSet).toHaveBeenCalledWith('unknown');
  });

  it('shows an Unknown mark as chosen and changes it to Known', async () => {
    const { marks, onSet } = marksOf('unknown');
    await renderIn(
      <EntryMenuSheet visible entryTitle="x" entryKind="idiom" marks={marks} onClose={jest.fn()} />,
    );

    expect(chosen()).toEqual(['Don’t know']);
    await fireEvent.press(screen.getByRole('button', { name: 'Know' }));
    expect(onSet).toHaveBeenCalledWith('known');
  });

  it('changes nothing on a tap on the mark the Entry has', async () => {
    const { marks, onSet, onClear } = marksOf('known');
    const onClose = jest.fn();
    await renderIn(
      <EntryMenuSheet visible entryTitle="x" entryKind="word" marks={marks} onClose={onClose} />,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Know' }));

    expect([onSet, onClear, onClose].map((fn) => fn.mock.calls.length)).toEqual([0, 0, 0]);
    expect(chosen()).toEqual(['Know']);
  });

  it('draws the letter under the Stress mark in the accent', async () => {
    await renderIn(
      <EntryMenuSheet
        visible
        entryTitle={`le${STRESS_MARK}mma`}
        entryKind="word"
        onClose={jest.fn()}
      />,
    );

    const { accent } = coreTokens.colors.light;
    expect(within(screen.getByTestId('entry-menu-title')).getByText('e')).toHaveStyle({
      color: accent,
    });
  });

  it('leaves the mark items out while Self-check conceals the card', async () => {
    const { marks } = marksOf(undefined);
    await renderIn(
      <ConcealedProvider value>
        <EntryMenuSheet visible entryTitle="x" entryKind="word" marks={marks} onClose={jest.fn()} />
      </ConcealedProvider>,
    );

    expect(labels()).toEqual(['Close']);
  });

  it('offers share, hide and report when given, and closes', async () => {
    const onShare = jest.fn();
    const onHide = jest.fn();
    const onReport = jest.fn();
    const onClose = jest.fn();
    await renderIn(
      <EntryMenuSheet
        visible
        entryTitle="x"
        entryKind="tip"
        onShare={onShare}
        onHide={onHide}
        onReport={onReport}
        onClose={onClose}
      />,
    );

    expect(labels()).toEqual(['Share', 'Hide', 'Report', 'Close']);
    await fireEvent.press(screen.getByRole('button', { name: 'Share' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Hide' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Report' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect([onShare, onHide, onReport, onClose].map((fn) => fn.mock.calls.length)).toEqual([
      1, 1, 1, 1,
    ]);
  });

  it('has every button read in the Edition’s language', async () => {
    await renderIn(
      <EntryMenuSheet
        visible
        entryTitle="x"
        entryKind="word"
        marks={marksOf('known').marks}
        onShare={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(5);
    for (const button of buttons) expect(button).toHaveProp('accessibilityLanguage', 'en');
  });

  it('offers to pin the Entry to the widget after share, or to unpin it while it is pinned', async () => {
    const onPin = jest.fn();
    await renderIn(
      <EntryMenuSheet
        visible
        entryTitle="x"
        entryKind="word"
        onShare={() => undefined}
        pin={{ pinned: false, onPress: onPin }}
        onClose={() => undefined}
      />,
    );

    expect(labels()).toEqual(['Share', 'Pin to the widget', 'Close']);
    await fireEvent.press(screen.getByRole('button', { name: 'Pin to the widget' }));
    expect(onPin).toHaveBeenCalledTimes(1);
  });

  it('says Unpin while the Entry is the Pinned Word', async () => {
    await renderIn(
      <EntryMenuSheet
        visible
        entryTitle="x"
        entryKind="word"
        pin={{ pinned: true, onPress: () => undefined }}
        onClose={() => undefined}
      />,
    );

    expect(labels()).toEqual(['Unpin', 'Close']);
  });
});

describe('the mark switch of the Entry menu', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  async function pass(ms: number) {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });
  }

  /** How far across the switch the raised half stands, in percent, and how clearly it shows. */
  function raised() {
    const plate = screen.getByTestId('entry-menu-raised', { includeHiddenElements: true });
    const { opacity, transform } = getAnimatedStyle(plate) as {
      opacity: number;
      transform: [{ translateX: number }];
    };
    const { left } = StyleSheet.flatten(plate.props['style']) as { left: string };
    return { left: parseFloat(left) + (100 * transform[0].translateX) / switchWidth, opacity };
  }

  function tick(mark: KnowledgeMark) {
    const { opacity } = getAnimatedStyle(
      screen.getByTestId(`entry-menu-${mark}-tick`, { includeHiddenElements: true }),
    ) as { opacity: number };
    return opacity;
  }

  const switchWidth = 200;

  async function renderMarked(
    mark: KnowledgeMark | undefined,
    reduceMotion = false,
    items: { onShare?: () => void } = {},
  ) {
    const given = marksOf(mark);
    const onClose = jest.fn();
    const sheet = (visible: boolean, marks: EntryMenuMarks) => (
      <SafeAreaProvider initialMetrics={metrics}>
        <EditionProvider edition={{ locale: 'en' }} strings={strings}>
          <ReduceMotionProvider reduceMotion={reduceMotion}>
            <EntryMenuSheet
              visible={visible}
              entryTitle="x"
              entryKind="word"
              marks={marks}
              onClose={onClose}
              {...items}
            />
          </ReduceMotionProvider>
        </EditionProvider>
      </SafeAreaProvider>
    );
    const { rerender, unmount } = await render(sheet(true, given.marks));
    await pass(1000);
    // The plate stands at its half before the switch is measured, and does not move for it.
    const before = raised();
    await fireEvent(screen.getByTestId('entry-menu-halves'), 'layout', {
      nativeEvent: { layout: { width: switchWidth } },
    });
    await pass(20);
    expect(raised()).toEqual(before);
    return {
      ...given,
      onClose,
      unmount,
      /** The caller draws the sheet again, open or not, with the Entry's mark now. */
      redraw: (visible: boolean, now: KnowledgeMark | undefined) =>
        rerender(sheet(visible, { ...given.marks, mark: now })),
    };
  }

  it('sets the mark at once and asks to close once the half is over and its tick shows', async () => {
    const { onSet, onClose, redraw } = await renderMarked('known');
    await fireEvent.press(screen.getByRole('button', { name: 'Don’t know' }));
    expect(onSet).toHaveBeenCalledWith('unknown');
    await redraw(true, 'unknown');

    await pass(230);
    expect(raised().left).toBe(0);
    expect([tick('unknown'), tick('known')]).toEqual([1, 0]);
    expect(onClose).not.toHaveBeenCalled();
    await pass(80);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps its rows while it waits to close after the first mark', async () => {
    const { redraw } = await renderMarked(undefined);
    await fireEvent.press(screen.getByRole('button', { name: 'Know' }));
    await redraw(true, 'known');

    expect(labels()).toEqual(['Don’t know', 'Know', 'Close']);
  });

  it('takes no second mark while it waits to close', async () => {
    const { onSet, onClear, redraw } = await renderMarked('known');
    await fireEvent.press(screen.getByRole('button', { name: 'Don’t know' }));
    await redraw(true, 'unknown');
    await fireEvent.press(screen.getByRole('button', { name: 'Know' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Clear mark' }));

    expect(onSet).toHaveBeenCalledTimes(1);
    expect(onClear).not.toHaveBeenCalled();
    expect(chosen()).toEqual(['Don’t know']);
  });

  it('opens nothing from its rows while it waits to close, so the toast of the mark is seen', async () => {
    const onShare = jest.fn();
    const { redraw } = await renderMarked(undefined, false, { onShare });
    await fireEvent.press(screen.getByRole('button', { name: 'Know' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Share' }));
    expect(onShare).not.toHaveBeenCalled();

    await redraw(false, 'known');
    await redraw(true, 'known');
    await fireEvent.press(screen.getByRole('button', { name: 'Share' }));
    expect(onShare).toHaveBeenCalledTimes(1);
  });

  it('closes at once by hand while it waits, and asks no second time, not even once open again', async () => {
    const { onSet, onClose, redraw } = await renderMarked('known');
    await fireEvent.press(screen.getByRole('button', { name: 'Don’t know' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    await redraw(false, 'unknown');
    await pass(100);
    await redraw(true, 'unknown');
    await pass(1000);

    expect(onClose).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Know' }));
    expect(onSet).toHaveBeenLastCalledWith('known');
  });

  it('asks nothing once it is taken off the screen', async () => {
    const { onClose, unmount } = await renderMarked('known');
    await fireEvent.press(screen.getByRole('button', { name: 'Don’t know' }));
    await unmount();
    await pass(1000);

    expect(onClose).not.toHaveBeenCalled();
  });

  it('asks to close at once under Reduce Motion', async () => {
    const { onSet, onClose } = await renderMarked('known', true);
    await fireEvent.press(screen.getByRole('button', { name: 'Don’t know' }));

    expect(onSet).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('raises no half and shows no tick with no mark', async () => {
    await renderMarked(undefined);

    expect(raised().opacity).toBe(0);
    expect([tick('unknown'), tick('known')]).toEqual([0, 0]);
  });

  it('stands at the chosen half as it opens', async () => {
    await renderMarked('known');

    expect(raised()).toEqual({ left: 50, opacity: 1 });
    expect([tick('unknown'), tick('known')]).toEqual([0, 1]);
  });

  it('moves the raised half over in 220 ms, its tick in 120 ms, before the new mark arrives', async () => {
    await renderMarked('known');
    await fireEvent.press(screen.getByRole('button', { name: 'Don’t know' }));

    expect(chosen()).toEqual(['Don’t know']);
    await pass(140);
    expect(raised().left).toBeGreaterThan(0);
    expect(raised().left).toBeLessThan(50);
    expect([tick('unknown'), tick('known')]).toEqual([1, 0]);
    await pass(100);
    expect(raised().left).toBe(0);
  });

  it('raises the first half in its place, with no slide', async () => {
    await renderMarked(undefined);
    await fireEvent.press(screen.getByRole('button', { name: 'Know' }));
    await pass(20);

    expect(raised().left).toBe(50);
    await pass(140);
    expect(raised().opacity).toBe(1);
  });

  it('draws both labels at one size at which the widest word of either fits its half', async () => {
    await renderMarked('known');
    const all = { includeHiddenElements: true };
    const label = (text: string) =>
      within(screen.getByTestId(`entry-menu-${text === 'Know' ? 'known' : 'unknown'}`)).getByText(
        text,
        all,
      );
    const size = (text: string) =>
      (StyleSheet.flatten(label(text).props['style']) as { fontSize: number }).fontSize;
    const whole = size('Know');
    expect(label('Know')).toHaveStyle({ opacity: 0 });

    await fireEvent(screen.getByTestId('entry-menu-known-room', all), 'layout', {
      nativeEvent: { layout: { width: 101 } },
    });
    await fireEvent(screen.getByTestId('entry-menu-words', all), 'textLayout', {
      nativeEvent: { lines: [{ width: 60 }, { width: 200 }] },
    });

    expect(size('Know')).toBeCloseTo(whole / 2);
    expect(size('Don’t know')).toBeCloseTo(whole / 2);
    expect(label('Know')).not.toHaveStyle({ opacity: 0 });
  });

  it('scrolls the heading, the switch and the rows, with Close pinned under them', async () => {
    await renderMarked('known');

    const scroll = within(screen.getByTestId('entry-menu-scroll'));
    for (const id of ['title', 'known', 'unknown', 'clear'])
      expect(scroll.getByTestId(`entry-menu-${id}`, { includeHiddenElements: true })).toBeTruthy();
    expect(scroll.queryByTestId('entry-menu-close')).toBeNull();
  });

  it('changes at once under Reduce Motion', async () => {
    await renderMarked('known', true);
    await fireEvent.press(screen.getByRole('button', { name: 'Don’t know' }));
    await pass(20);

    expect(raised()).toEqual({ left: 0, opacity: 1 });
    expect([tick('unknown'), tick('known')]).toEqual([1, 0]);
  });
});

describe('the grabber of the Entry menu', () => {
  it.each([
    ['light', coreTokens.colors.light.tileEdge],
    ['dark', coreTokens.colors.dark.muted],
  ] as const)('stands out on the sheet in the %s Theme', async (colorScheme, color) => {
    await renderIn(
      <TokensProvider tokens={coreTokens} colorScheme={colorScheme}>
        <EntryMenuSheet visible entryTitle="x" entryKind="word" onClose={jest.fn()} />
      </TokensProvider>,
    );

    expect(screen.getByTestId('entry-menu-grabber')).toHaveStyle({ backgroundColor: color });
  });
});

describe('CornerActions', () => {
  it('opens the menu from its «⋯» button', async () => {
    const onMore = jest.fn();
    await renderIn(<CornerActions onMore={onMore} />);

    await fireEvent.press(screen.getByRole('button', { name: 'More' }));
    expect(onMore).toHaveBeenCalled();
  });
});

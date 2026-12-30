import type { AnyEntryCard } from '@slovo/core';
import {
  EditionProvider,
  EntryCard,
  EntryDetails,
  HapticsProvider,
  TokensProvider,
  UndoToastProvider,
  useUndoToast,
  VerticalPager,
} from '@slovo/ui';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import type { ComponentRef } from 'react';
import { Pressable, StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { testStrings } from '../test-strings';
import { coreTokens, space } from '../tokens';

const strings = testStrings({
  wordCard: { tabSource: 'Source', example: '{text}', exampleAuthor: '— {author}' },
  idiomCard: {
    idiomTypes: { idiom: 'idiom', placeName: 'place name', proverb: 'proverb' },
    heading: '{expression}, {type}',
    etymology: 'Origin',
    source: 'Source: {source}',
    tabs: { essence: 'Essence', origin: 'Origin', example: 'Example' },
  },
  correctionCard: { nonStandard: 'Often said', standard: 'Better', source: 'Source: {source}' },
  tipCard: {
    chip: 'tip',
    heading: 'Tip: {title}',
    tabs: { rule: 'Rule', exceptions: 'Exceptions' },
  },
});

const idiom: AnyEntryCard = {
  kind: 'idiom',
  entryId: 'i_bushes',
  model: {
    kind: 'idiom',
    idiomId: 'i_bushes',
    expression: 'to beat the bushes',
    idiomType: 'idiom',
    primaryDefinition: 'To idle about.',
    extraDefinitions: [],
    examples: [{ text: 'He beat the bushes all day.' }],
    etymology: 'From the hunt.',
    sourceNames: [],
  },
};

const tip: AnyEntryCard = {
  kind: 'tip',
  entryId: 't_time',
  model: {
    kind: 'tip',
    tipId: 't_time',
    title: 'What time is it?',
    nonStandardForm: undefined,
    standardForm: 'What time is it?',
    explanation: 'Time is asked by its hour, not by its amount.',
    example: undefined,
    exceptions: undefined,
    sourceNames: [],
  },
};

async function renderDetails(card: AnyEntryCard) {
  await render(
    <EditionProvider edition={{ locale: 'en' }} strings={strings}>
      <EntryDetails card={card} back="Back" onBack={jest.fn()} topInset={0} bottomInset={0} />
    </EditionProvider>,
  );
}

describe('Entry details of a kind other than a Word (owner 15.11)', () => {
  it.each([
    [
      'an Idiom',
      idiom,
      'To beat the bushes',
      'Idiom',
      'to beat the bushes, idiom',
      'To idle about.',
    ],
    [
      'a Tip',
      tip,
      'What time is it?',
      'Tip',
      'Tip: What time is it?',
      'Time is asked by its hour, not by its amount.',
    ],
  ])(
    'heads %s in the red panel with its kind under it, and its meaning on the ground with no card frame',
    async (_, card, title, kind, heading, meaning) => {
      await renderDetails(card);

      const panel = screen.getByTestId('entry-panel');
      expect(within(panel).getByTestId('entry-panel-title')).toHaveTextContent(title);
      expect(within(panel).getByRole('header', { name: heading })).toBeOnTheScreen();
      expect(
        within(panel).getByTestId('entry-panel-kind', { includeHiddenElements: true }),
      ).toHaveTextContent(kind);
      expect(screen.queryByTestId(`${card.kind}-card`)).not.toBeOnTheScreen();
      expect(screen.queryByTestId(`${card.kind}-kicker-row`)).not.toBeOnTheScreen();
      const body = screen.getByTestId('entry-body');
      expect(within(body).getByText(meaning)).toBeOnTheScreen();
    },
  );
});

describe('the giant letter of the red panel', () => {
  it('stands in the dark edge of the accent, for the white title runs over it', async () => {
    await renderDetails(idiom);
    await fireEvent(screen.getByTestId('entry-panel'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 240 } },
    });

    const { accentEdge, onAccent } = coreTokens.colors.light;
    expect(screen.getByTestId('entry-panel-title')).toHaveStyle({ color: onAccent });
    expect(screen.getByTestId('entry-panel-letter', { includeHiddenElements: true })).toHaveStyle({
      color: accentEdge,
    });
  });

  // The descent and the height of a capital of each Word Font's file, in em, measured in CoreText.
  it.each([
    ['LiterataWord-ExtraBold', 0.257, 0.795],
    ['BonaNovaWord-Bold', 0.291, 0.825],
    ['PlaypenSansWord-ExtraBold', 0.302, 0.802],
  ])(
    'shows the top of a capital of %s, on the screen and inside the text’s box',
    async (family, descent, capital) => {
      const word = { files: [{ weight: '800' as const, family }], trackingScale: 0.3 };
      await render(
        <TokensProvider
          tokens={{ ...coreTokens, fontFamilies: { ...coreTokens.fontFamilies, word } }}
          colorScheme="light"
        >
          <EditionProvider edition={{ locale: 'en' }} strings={strings}>
            <EntryDetails
              card={idiom}
              back="Back"
              onBack={jest.fn()}
              topInset={0}
              bottomInset={0}
            />
          </EditionProvider>
        </TokensProvider>,
      );
      await fireEvent(screen.getByTestId('entry-panel'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 300 } },
      });
      const letter = screen.getByTestId('entry-panel-letter', { includeHiddenElements: true });
      const style = StyleSheet.flatten(letter.props['style'] as StyleProp<TextStyle>);
      /** A length of the letter's style; one that is missing fails every comparison below. */
      const points = (name: 'top' | 'fontSize' | 'lineHeight' | 'paddingTop' | 'marginTop') =>
        typeof style?.[name] === 'number' ? style[name] : NaN;

      // iOS keeps the descent at the foot of the line and stands the letter on it.
      const topInLine = points('lineHeight') - (descent + capital) * points('fontSize');
      expect(points('paddingTop') + topInLine).toBeGreaterThanOrEqual(0);
      expect(
        points('top') + points('marginTop') + points('paddingTop') + topInLine,
      ).toBeGreaterThanOrEqual(-2);
    },
  );
});

describe('the undo toast over Entry details', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  /** The card's own action, such as «Hide», which raises a toast with an undo. */
  function Hide() {
    const show = useUndoToast();
    return (
      <Pressable
        testID="hide"
        onPress={() => {
          show({ message: 'Hidden', undoLabel: 'Undo', onUndo: jest.fn() });
        }}
      />
    );
  }
  const slots = { corner: <Hide />, swipe: undefined };

  /** Raises the toast on a screen 667 high whose card's tab bar, if any, starts 615 down. */
  async function raiseToast(shown: React.ReactNode) {
    // Jest measures no view, and its views share one measureLayout.
    jest
      .spyOn(Text.prototype as ComponentRef<typeof Text>, 'measureLayout')
      .mockImplementation(function (this: { props?: { accessibilityRole?: string } }, _host, done) {
        if (this.props?.accessibilityRole === 'tablist') done(22, 615, 331, 52);
      });
    await render(
      <GestureHandlerRootView>
        <EditionProvider edition={{ locale: 'en' }} strings={strings}>
          <HapticsProvider
            haptics={{
              selection: jest.fn(),
              impactLight: jest.fn(),
              impactMedium: jest.fn(),
              success: jest.fn(),
              warning: jest.fn(),
            }}
          >
            <UndoToastProvider>{shown}</UndoToastProvider>
          </HapticsProvider>
        </EditionProvider>
      </GestureHandlerRootView>,
    );
    const layout = { nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 667 } } };
    await fireEvent(screen.getByTestId('undo-toast-screen'), 'layout', layout);
    if (screen.queryByTestId('pager') !== null)
      await fireEvent(screen.getByTestId('pager'), 'layout', layout);
    await fireEvent.press(screen.getByTestId('hide'));
  }
  const details = (card: AnyEntryCard) => (
    <EntryDetails
      card={card}
      back="Back"
      onBack={jest.fn()}
      topInset={0}
      bottomInset={0}
      slots={slots}
    />
  );

  it("stands clear above the card's tabs, at its usual sides", async () => {
    await raiseToast(details(idiom));

    expect(screen.getByTestId('idiom-tab-essence')).toBeOnTheScreen();
    expect(screen.getByTestId('undo-toast')).toHaveStyle({
      left: space[3] + 2,
      right: space[3] + 2,
      bottom: 667 - 615 + space[2],
    });
  });

  it('keeps its usual place over a card with no tabs', async () => {
    await raiseToast(details(tip));

    expect(screen.queryByTestId(/^tip-tab-(rule|exceptions)$/)).toBeNull();
    expect(screen.getByTestId('undo-toast')).toHaveStyle({ bottom: space[8] + space[2] });
  });

  it("minds no tabs of a card on a pager's page, raised by that card or beside it (owner 09.12)", async () => {
    /** Another page's toast, such as the Weekly Recap's, raised over no card. */
    function Recap() {
      const show = useUndoToast();
      return (
        <Pressable
          testID="recap"
          onPress={() => {
            show({ message: 'Done' });
          }}
        />
      );
    }
    await raiseToast(
      <>
        <VerticalPager
          testID="pager"
          items={['entry']}
          renderPage={() => <EntryCard card={idiom} slots={slots} />}
        />
        <Recap />
      </>,
    );

    expect(screen.getByTestId('idiom-tab-essence')).toBeOnTheScreen();
    expect(screen.getByTestId('undo-toast')).toHaveStyle({ bottom: space[2] });

    await fireEvent.press(screen.getByTestId('recap'));

    expect(screen.getByTestId('undo-toast-message')).toHaveTextContent('Done');
    expect(screen.getByTestId('undo-toast')).toHaveStyle({ bottom: space[8] + space[2] });
  });
});

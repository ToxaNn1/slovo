import type { Haptics, WordCardModel, YesterdayQuiz } from '@slovo/core';
import {
  EditionProvider,
  HapticsProvider,
  ReduceMotionProvider,
  VerticalPager,
  YesterdayCard,
} from '@slovo/ui';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { Dimensions, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';
import { testStrings } from '../test-strings';
import { feedShort, noticeOverrunSettles, quizOption, yesterdayCard } from '../tokens';

const strings = testStrings({
  feedNotices: {
    yesterday: { title: 'Remember yesterday’s word?', right: 'Spot on!', wrong: 'Almost.' },
  },
  wordCard: { stress: 'stress on {vowels}', stressOr: 'or' },
  game: { round: { correct: 'Right', chosen: 'Your pick' } },
});

const word: WordCardModel = {
  kind: 'word',
  wordId: 'w1',
  lemma: 'meek',
  stressedVowels: [],
  partOfSpeech: 'noun',
  gender: undefined,
  primaryDefinition: 'Quiet and gentle.',
  example: undefined,
  synonyms: [],
  antonyms: [],
  registers: [],
  region: undefined,
  history: undefined,
  categoryId: 'k1',
  categoryName: undefined,
  details: undefined,
  linkedCorrections: [],
  synonymRow: undefined,
  sourceNames: [],
};

/** The right meaning second among the three. */
const quiz: YesterdayQuiz = {
  meanings: ['A storm cloud.', 'Quiet and gentle.', 'An old coin.'],
  right: 1,
};

const warning = jest.fn();
const impactMedium = jest.fn();
const haptics: Haptics = {
  selection: jest.fn(),
  impactLight: jest.fn(),
  impactMedium,
  success: jest.fn(),
  warning,
};

/** The Feed's pages: the Yesterday card, then the next Entry's card behind it. */
const PAGES = ['yesterday', 'next'] as const;

async function renderFeed({
  given = quiz,
  reduceMotion = false,
  fill = false,
  onOverrun,
}: { given?: YesterdayQuiz; reduceMotion?: boolean; fill?: boolean; onOverrun?: () => void } = {}) {
  const onAnswer = jest.fn();
  await render(
    <ReduceMotionProvider reduceMotion={reduceMotion}>
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <HapticsProvider haptics={haptics}>
          <VerticalPager
            testID="pager"
            items={PAGES}
            onIndexChange={jest.fn()}
            renderPage={(page) =>
              page === 'yesterday' ? (
                <YesterdayCard
                  word={word}
                  quiz={given}
                  fill={fill}
                  onAnswer={onAnswer}
                  onOverrun={onOverrun}
                />
              ) : (
                <Text>Next</Text>
              )
            }
          />
        </HapticsProvider>
      </EditionProvider>
    </ReduceMotionProvider>,
  );
  // The pages are drawn once the pager knows its height.
  await fireEvent(screen.getByTestId('pager'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 800 } },
  });
  return { onAnswer };
}

/** The shake and the pop an option's motion holds now. */
function motionOf(place: number): { translateX: number; scale: number } {
  const { transform } = getAnimatedStyle(
    screen.getByTestId(`yesterday-option-${String(place)}-motion`),
  ) as { transform: [{ translateX: number }, { scale: number }] };
  return { translateX: transform[0].translateX, scale: transform[1].scale };
}

/** Lets `ms` of the motion run, the frames on the faked timers. */
async function moveFor(ms: number) {
  await act(() => {
    jest.advanceTimersByTime(ms);
  });
}

const option = (meaning: string) => screen.getByRole('button', { name: meaning });
const verdict = () => screen.getByTestId('yesterday-verdict');

async function pass(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('the Yesterday card', () => {
  it('asks about yesterday’s Word: its Lemma and three meanings, no verdict yet', async () => {
    await renderFeed();

    expect(screen.getByTestId('feed-notice-yesterday')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Remember yesterday’s word?' })).toBeTruthy();
    expect(screen.getByText('Meek')).toBeTruthy();
    for (const meaning of quiz.meanings) expect(option(meaning)).toBeTruthy();
    expect(verdict()).toHaveTextContent('');
  });

  it('fills its page as a fixed frame, and its meanings scroll inside it, never the page (owner, 16.11)', async () => {
    await renderFeed({ fill: true });

    const card = screen.getByTestId('feed-notice-yesterday');
    expect(card).toHaveStyle({ flexGrow: 1, overflow: 'hidden' });
    expect(within(card).getByTestId('feed-notice-yesterday-scroll').type).toBe('RCTScrollView');
    expect(within(card).getByTestId('yesterday-options')).toBeTruthy();
  });

  it('filled, on its own page or under the Weekly Recap, leaves no room under it, the question on top and the answers at the bottom (owner, 28.12)', async () => {
    await renderFeed({ fill: true });

    expect(screen.getByTestId('yesterday')).toHaveStyle({ flex: 1 });
    const { style } = screen.getByTestId('yesterday').props as { style: StyleProp<ViewStyle> };
    expect(StyleSheet.flatten(style)?.paddingBottom).toBeUndefined();
    expect(screen.getByTestId('yesterday-answers')).toHaveStyle({ marginTop: 'auto' });
  });

  it('filled, stretches its content to the card’s inside, so the answers reach the card’s bottom before and after a pick', async () => {
    await renderFeed({ fill: true });
    const card = screen.getByTestId('feed-notice-yesterday');
    const content = () =>
      StyleSheet.flatten(
        (
          screen.getByTestId('feed-notice-yesterday-scroll').props as {
            contentContainerStyle: StyleProp<ViewStyle>;
          }
        ).contentContainerStyle,
      );

    await fireEvent(card, 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 502 } },
    });

    // The frame's hairline border on both sides is outside the content.
    expect(content()).toMatchObject({ minHeight: 500, flexGrow: 1 });
    await fireEvent.press(option('Quiet and gentle.'));
    expect(content()).toMatchObject({ minHeight: 500, flexGrow: 1 });
  });

  it('sets its options apart by a clear gap below each one’s edge, and a long meaning clear of the tile’s edges (owner, 16.11)', async () => {
    await renderFeed();

    // The gap runs from the bottom of an option's edge to the next option's top.
    expect(screen.getByTestId('yesterday-options')).toHaveStyle({ gap: yesterdayCard.optionGap });
    expect(screen.getByTestId('yesterday-option-0-face')).toHaveStyle({
      paddingVertical: quizOption.paddingVertical,
    });
  });

  // App pass 06.12: on iPhone SE under «Твій тиждень» the second option was cut, with no sign the card scrolls.
  describe('filled, while its frame is too short for every option', () => {
    const scroll = () => screen.getByTestId('feed-notice-yesterday-scroll');
    const more = () =>
      screen.queryByTestId('feed-notice-yesterday-more', { includeHiddenElements: true });
    async function layOut({ height, content }: { height: number; content: number }) {
      await fireEvent(scroll(), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 360, height } },
      });
      await fireEvent(scroll(), 'contentSizeChange', 360, content);
    }

    it('fades its foot with an arrow while options lie below', async () => {
      await renderFeed({ fill: true });
      await layOut({ height: 240, content: 380 });
      expect(more()).toBeTruthy();
    });

    it('drops the sign once scrolled to its end', async () => {
      await renderFeed({ fill: true });
      await layOut({ height: 240, content: 380 });
      await fireEvent(scroll(), 'scrollEndDrag', {
        nativeEvent: {
          contentOffset: { x: 0, y: 140 },
          layoutMeasurement: { width: 360, height: 240 },
        },
      });
      expect(more()).toBeNull();
    });

    it('says so once its texts have settled, also when only its blank foot is cut', async () => {
      const onOverrun = jest.fn();
      await renderFeed({ fill: true, onOverrun });
      await layOut({ height: 370, content: 380 });
      await pass(noticeOverrunSettles - 1);
      expect(onOverrun).not.toHaveBeenCalled();
      await pass(1);
      expect(onOverrun).toHaveBeenCalledTimes(1);
    });

    it('says nothing when it was too short for a moment only', async () => {
      const onOverrun = jest.fn();
      await renderFeed({ fill: true, onOverrun });
      await layOut({ height: 240, content: 380 });
      await layOut({ height: 380, content: 380 });
      await pass(noticeOverrunSettles);
      expect(onOverrun).not.toHaveBeenCalled();
    });

    it('shows no sign when every option fits', async () => {
      await renderFeed({ fill: true });
      await layOut({ height: 380, content: 380 });
      expect(more()).toBeNull();
    });
  });

  it('on the smallest phone sits tighter, its parts and options closer and its padding less', async () => {
    const window = Dimensions.get('window');
    Dimensions.set({ window: { ...window, height: 667 } });
    try {
      await renderFeed({ fill: true });
      expect(screen.getByTestId('yesterday-options')).toHaveStyle({
        gap: feedShort.yesterday.optionGap,
      });
      expect(screen.getByTestId('yesterday-answers')).toHaveStyle({
        gap: feedShort.yesterday.gap,
      });
      const content = StyleSheet.flatten(
        (scroll().props as { contentContainerStyle: StyleProp<ViewStyle> }).contentContainerStyle,
      );
      expect(content).toMatchObject({ padding: feedShort.padding, gap: feedShort.yesterday.gap });
    } finally {
      Dimensions.set({ window });
    }
    function scroll() {
      return screen.getByTestId('feed-notice-yesterday-scroll');
    }
  });

  it('lights a right pick with a check, says «Spot on!» and gives the answer', async () => {
    const { onAnswer } = await renderFeed();

    await fireEvent.press(option('Quiet and gentle.'));

    expect(onAnswer).toHaveBeenCalledWith(1);
    expect(screen.getByRole('button', { name: 'Quiet and gentle., Right' })).toBeTruthy();
    expect(screen.getByTestId('yesterday-option-1-check')).toBeTruthy();
    expect(verdict()).toHaveTextContent('Spot on!');
  });

  it('crosses a wrong pick, lights the right one a moment later and fades the rest', async () => {
    const { onAnswer } = await renderFeed();

    await fireEvent.press(option('A storm cloud.'));

    expect(onAnswer).toHaveBeenCalledWith(0);
    expect(screen.getByRole('button', { name: 'A storm cloud., Your pick' })).toBeTruthy();
    expect(screen.getByTestId('yesterday-option-0-cross')).toBeTruthy();
    expect(verdict()).toHaveTextContent('Almost.');
    expect(screen.queryByTestId('yesterday-option-1-check')).toBeNull();
    expect(screen.getByTestId('yesterday-option-2-place')).toHaveStyle({ opacity: 0.5 });
    expect(screen.getByTestId('yesterday-option-0-place')).toHaveStyle({
      transform: [{ translateY: 3 }],
    });

    await pass(400);

    expect(screen.getByTestId('yesterday-option-1-check')).toBeTruthy();
  });

  it('warns at a wrong pick and plays no lost Life after it: the quiz has no Lives (app pass 07.12)', async () => {
    warning.mockClear();
    impactMedium.mockClear();
    await renderFeed();

    await fireEvent.press(option('A storm cloud.'));
    await pass(1000);

    expect(warning).toHaveBeenCalledTimes(1);
    expect(impactMedium).not.toHaveBeenCalled();
  });

  it('clears the pick on a second tap, and gives only the first pick', async () => {
    const { onAnswer } = await renderFeed();

    await fireEvent.press(option('A storm cloud.'));
    await fireEvent.press(option('A storm cloud., Your pick'));

    expect(verdict()).toHaveTextContent('');
    expect(screen.queryByTestId('yesterday-option-0-cross')).toBeNull();
    await pass(400);
    expect(screen.queryByTestId('yesterday-option-1-check')).toBeNull();

    await fireEvent.press(option('Quiet and gentle.'));

    expect(verdict()).toHaveTextContent('Spot on!');
    expect(onAnswer).toHaveBeenCalledTimes(1);
  });

  it('lights the right one a moment after the wrong pick again, once the pick was cleared', async () => {
    await renderFeed();
    await fireEvent.press(option('A storm cloud.'));
    await pass(400);
    await fireEvent.press(option('A storm cloud., Your pick'));

    await fireEvent.press(option('A storm cloud.'));

    expect(screen.queryByTestId('yesterday-option-1-check')).toBeNull();
    await pass(400);
    expect(screen.getByTestId('yesterday-option-1-check')).toBeTruthy();
  });

  it('VoiceOver reads only the pick as selected, not the right one it lights', async () => {
    await renderFeed();

    await fireEvent.press(option('A storm cloud.'));
    await pass(400);

    expect(screen.getByRole('button', { name: 'A storm cloud., Your pick' })).toBeSelected();
    expect(screen.getByRole('button', { name: 'Quiet and gentle., Right' })).not.toBeSelected();
  });

  it('shows the pick an answered quiz keeps, and gives no answer again', async () => {
    const { onAnswer } = await renderFeed({ given: { ...quiz, answered: 2 } });

    expect(screen.getByTestId('yesterday-option-2-cross')).toBeTruthy();
    expect(screen.getByTestId('yesterday-option-1-check')).toBeTruthy();

    await fireEvent.press(option('An old coin., Your pick'));
    await fireEvent.press(option('Quiet and gentle.'));

    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('shakes a wrong pick and pops the right one as it lights', async () => {
    await renderFeed();

    await fireEvent.press(option('A storm cloud.'));
    await moveFor(40);
    expect(motionOf(0).translateX).toBeLessThan(0);

    await moveFor(400);
    expect(motionOf(1).scale).toBeLessThan(1);
  });

  it('under Reduce Motion neither shakes nor pops', async () => {
    await renderFeed({ reduceMotion: true });

    await fireEvent.press(option('A storm cloud.'));
    await moveFor(40);
    expect(motionOf(0).translateX).toBe(0);

    await moveFor(400);
    expect(screen.getByTestId('yesterday-option-1-check')).toBeTruthy();
    expect(motionOf(1).scale).toBe(1);
  });
});

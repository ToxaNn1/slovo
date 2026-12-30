import type { ProgressState } from '@slovo/core';
import {
  EditionProvider,
  StatsPill,
  StatsSheet,
  StreakReturnSheet,
  TokensProvider,
} from '@slovo/ui';
import { coreTokens } from '@slovo/ui/tokens';
import { describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { testStrings } from '../test-strings';

const plural = (text: string) => ({ one: text, few: text, many: text, other: text });
/** A count whose every form names itself, so a test reads which form the language picked. */
const forms = (noun: string) => ({
  one: `{count} ${noun} (one)`,
  few: `{count} ${noun} (few)`,
  many: `{count} ${noun} (many)`,
  other: `{count} ${noun} (other)`,
});

const strings = testStrings({
  game: {
    round: { progress: '{passed} of {total}' },
    modes: {
      'guess-word': { title: 'Guess the word' },
      timed: { title: 'Timed' },
    },
  },
  stats: {
    title: 'Stats',
    close: 'Close',
    pillLabel: plural('Stats: streak {count}'),
    pillLabelWithoutStreak: 'Stats',
    streak: plural('days in a row'),
    bestStreak: 'best streak {count}',
    seenToday: plural('seen today'),
    favorites: 'favorites',
    inCollections: plural('in collections'),
    gameBests: 'Best games',
    gameBestOf: '{n} of {total}',
    playNow: 'Play now',
    known: 'know {counts}',
    knownJoiner: ' · ',
    knownByKind: {
      word: forms('word'),
      correction: forms('correction'),
      idiom: forms('idiom'),
      synonymRow: forms('synonymRow'),
      tip: forms('tip'),
    },
    dueToday: 'due today: {count}',
    moods: 'moods: {counts}',
    moodDays: forms('day'),
    streakReturn: {
      title: 'Return the streak?',
      until: 'until yesterday',
      text: 'No word yesterday.',
      accept: forms('days back'),
      startNew: 'Start anew',
    },
  },
});

const progress: ProgressState = {
  streak: 12,
  bestStreak: 30,
  freezesHeld: 0,
  freezesUsed: 0,
  seenToday: 4,
  favorites: 7,
  inCollections: 3,
  gameBests: [],
  known: { word: 0, correction: 0, idiom: 0, synonymRow: 0, tip: 0 },
  dueToday: 0,
};

const wordsAndCorrections = ['word', 'correction'] as const;

async function renderInEdition(children: ReactNode, locale = 'en') {
  await render(
    <SafeAreaProvider
      initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: zeroInsets }}
    >
      <EditionProvider edition={{ locale }} strings={strings}>
        {children}
      </EditionProvider>
    </SafeAreaProvider>,
  );
}

const zeroInsets = { top: 0, left: 0, right: 0, bottom: 0 };

describe('StatsPill', () => {
  it('draws the Streak', async () => {
    await renderInEdition(<StatsPill streak={12} onPress={() => undefined} />);

    expect(screen.getByRole('button', { name: 'Stats: streak 12' })).toBeOnTheScreen();
    expect(screen.getByText('12')).toBeOnTheScreen();
  });

  it('stays as the flame alone while the Streak is hidden, and opens the sheet', async () => {
    const onPress = jest.fn();
    await renderInEdition(<StatsPill streak={12} hideStreak onPress={onPress} />);

    expect(screen.queryByText('12')).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Stats: streak 12' })).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Stats' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('StatsPill with a goal', () => {
  const goal = { seen: 3, goal: 10, met: false, label: 'Goal: 3 of 10' };

  it('shows the goal beside the Streak and reads it after the Streak', async () => {
    await renderInEdition(<StatsPill streak={12} goal={goal} onPress={() => undefined} />);

    expect(screen.getByText('3/10')).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'Stats: streak 12. Goal: 3 of 10' }),
    ).toBeOnTheScreen();
  });

  it('keeps the goal while the Streak is hidden, and a tap opens the sheet', async () => {
    const onPress = jest.fn();
    await renderInEdition(<StatsPill streak={12} hideStreak goal={goal} onPress={onPress} />);

    expect(screen.queryByText('12')).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Stats. Goal: 3 of 10' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('the looks of the StatsPill', () => {
  const tokens = coreTokens;
  const { accentEdge, background } = tokens.colors.light;
  const goal = { seen: 142, goal: 350, met: false, label: 'Today: 142 of 350' };
  const draw = (pill: ReactNode, colorScheme: 'light' | 'dark' = 'light') =>
    renderInEdition(
      <TokensProvider tokens={tokens} colorScheme={colorScheme}>
        {pill}
      </TokensProvider>,
    );

  it.each(['light', 'dark'] as const)(
    'sets the Streak and a goal met in cream on the deep accent in the %s Theme',
    async (scheme) => {
      await draw(
        <StatsPill streak={128} goal={{ ...goal, met: true }} onPress={() => undefined} />,
        scheme,
      );

      expect(screen.getByTestId('stats-pill-streak-ground')).toHaveStyle({
        backgroundColor: accentEdge,
      });
      expect(screen.getByText('128')).toHaveStyle({ color: background });
      // Met, the goal stands alone beside a check.
      expect(screen.getByText('350')).toHaveStyle({ color: background });
      expect(screen.getByTestId('stats-pill-met')).toBeOnTheScreen();
      expect(screen.queryByTestId('stats-pill-progress')).toBeNull();
    },
  );

  it.each([
    [0, '0%'],
    [175, '50%'],
  ])('fills the strip with the goal: %i of 350', async (seen, width) => {
    await draw(<StatsPill streak={2} goal={{ ...goal, seen }} onPress={() => undefined} />);

    expect(screen.getByTestId('stats-pill-progress')).toHaveStyle({ width });
  });

  it('draws the rest of the bar too, and no first mark before the first Word', async () => {
    await draw(<StatsPill streak={2} goal={{ ...goal, seen: 0 }} onPress={() => undefined} />);
    expect(screen.getByTestId('stats-pill-progress')).not.toHaveStyle({ minWidth: 4 });

    await screen.unmount();
    await draw(<StatsPill streak={2} goal={{ ...goal, seen: 1 }} onPress={() => undefined} />);
    expect(screen.getByTestId('stats-pill-progress')).toHaveStyle({ minWidth: 4 });
  });

  it('is quiet on a Streak of 0, but not while the Streak is hidden, which would tell it', async () => {
    await draw(<StatsPill streak={0} onPress={() => undefined} />);
    expect(screen.getByTestId('stats-pill-streak-ground')).toHaveStyle({
      backgroundColor: tokens.colors.light.surfaceSunken,
    });

    await screen.unmount();
    await draw(<StatsPill streak={0} hideStreak onPress={() => undefined} />);
    expect(screen.getByTestId('stats-pill-streak-ground')).toHaveStyle({
      backgroundColor: accentEdge,
    });
  });
});

describe('StreakReturnSheet', () => {
  it('draws the broken Streak and returns it', async () => {
    const onReturn = jest.fn();
    const onStartNew = jest.fn();
    await renderInEdition(
      <StreakReturnSheet visible streak={23} onReturn={onReturn} onStartNew={onStartNew} />,
    );

    expect(screen.getByTestId('streak-return-streak')).toHaveProp(
      'accessibilityLabel',
      '23, days in a row, until yesterday',
    );
    expect(screen.getByText('No word yesterday.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('23 days back (other)'));
    expect(onReturn).toHaveBeenCalledTimes(1);
    expect(onStartNew).not.toHaveBeenCalled();
  });

  it('starts anew from its second button', async () => {
    const onStartNew = jest.fn();
    await renderInEdition(
      <StreakReturnSheet visible streak={23} onReturn={() => undefined} onStartNew={onStartNew} />,
    );

    await fireEvent.press(screen.getByText('Start anew'));
    expect(onStartNew).toHaveBeenCalledTimes(1);
  });
});

describe('StatsSheet', () => {
  it('draws the Streak and the counts', async () => {
    await renderInEdition(<StatsSheet visible stats={progress} onClose={() => undefined} />);

    expect(screen.getByTestId('stats-streak')).toBeOnTheScreen();
    expect(screen.getByText('best streak 30')).toBeOnTheScreen();
    expect(screen.getByTestId('stats-favorites')).toBeOnTheScreen();
  });

  it('closes from its close button', async () => {
    const onClose = jest.fn();
    await renderInEdition(<StatsSheet visible stats={progress} onClose={onClose} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps the counts but draws neither the Streak nor the Best Streak while the Streak is hidden', async () => {
    await renderInEdition(
      <StatsSheet visible hideStreak stats={progress} onClose={() => undefined} />,
    );

    expect(screen.queryByTestId('stats-streak')).not.toBeOnTheScreen();
    expect(screen.queryByText('best streak 30')).not.toBeOnTheScreen();
    expect(screen.getByTestId('stats-favorites')).toBeOnTheScreen();
  });

  it('draws a row of each Game Mode with a Best result, out of its Round limit or bare', async () => {
    await renderInEdition(
      <StatsSheet
        visible
        stats={{
          ...progress,
          gameBests: [
            { modeId: 'guess-word', best: { result: 12, of: 15 } },
            { modeId: 'timed', best: { result: 16 } },
          ],
        }}
        onClose={() => undefined}
      />,
    );

    expect(screen.getByText('Best games')).toBeOnTheScreen();
    expect(screen.getByTestId('stats-game-best-guess-word')).toHaveAccessibleName(
      'Guess the word: 12 of 15',
    );
    // «На час» has no Round limit: its record is no part of 15.
    expect(screen.getByTestId('stats-game-best-timed')).toHaveAccessibleName('Timed: 16');
    expect(screen.queryByText('16 of 15')).not.toBeOnTheScreen();
  });

  it('draws no Best results before a Game has finished', async () => {
    await renderInEdition(<StatsSheet visible stats={progress} onClose={() => undefined} />);

    expect(screen.queryByText('Best games')).not.toBeOnTheScreen();
  });

  it('plays from «Play now», and draws no such button without a way to play', async () => {
    const onPlay = jest.fn();
    await renderInEdition(
      <StatsSheet visible stats={progress} onClose={() => undefined} onPlay={onPlay} />,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Play now' }));

    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  it('draws no «Play now» while the Game is off', async () => {
    await renderInEdition(<StatsSheet visible stats={progress} onClose={() => undefined} />);

    expect(screen.queryByRole('button', { name: 'Play now' })).not.toBeOnTheScreen();
  });

  // Spec #461: the knowledge rows, in the plural forms of Ukrainian.
  it.each([
    [1, 'one'],
    [2, 'few'],
    [5, 'many'],
    [11, 'many'],
    [21, 'one'],
  ])('draws the Known Words, Corrections and Idioms and today’s Review for %i', async (n, form) => {
    await renderInEdition(
      <StatsSheet
        visible
        stats={{
          ...progress,
          known: { word: n, correction: n, idiom: n, synonymRow: n, tip: n },
          dueToday: n,
        }}
        onClose={() => undefined}
      />,
      'uk',
    );

    expect(screen.getByTestId('stats-known')).toHaveAccessibleName(
      `know ${String(n)} word (${form}) · ${String(n)} correction (${form}) · ${String(n)} idiom (${form})`,
    );
    // Each kind shows its number over its name.
    expect(screen.getByText(`word (${form})`, { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.getByText(`idiom (${form})`, { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.getByText(`due today: ${String(n)}`)).toBeOnTheScreen();
  });

  it('draws different Word and Correction counts in their own forms, and 0 due', async () => {
    await renderInEdition(
      <StatsSheet
        visible
        knowledge={wordsAndCorrections}
        stats={{
          ...progress,
          known: { word: 12, correction: 3, idiom: 8, synonymRow: 0, tip: 0 },
          dueToday: 0,
        }}
        onClose={() => undefined}
      />,
      'uk',
    );

    expect(screen.getByTestId('stats-known')).toHaveAccessibleName(
      'know 12 word (many) · 3 correction (few)',
    );
    expect(screen.queryByText(/idiom/)).not.toBeOnTheScreen();
    expect(screen.getByText('due today: 0')).toBeOnTheScreen();
  });

  // Spec #549, #565: the Known Idioms after the Known Corrections while the reader sees Idioms.
  it('draws the Known Idioms after the Known Corrections', async () => {
    await renderInEdition(
      <StatsSheet
        visible
        knowledge={['word', 'correction', 'idiom']}
        stats={{
          ...progress,
          known: { word: 120, correction: 12, idiom: 8, synonymRow: 0, tip: 0 },
        }}
        onClose={() => undefined}
      />,
      'uk',
    );

    expect(screen.getByTestId('stats-known')).toHaveAccessibleName(
      'know 120 word (many) · 12 correction (many) · 8 idiom (many)',
    );
  });

  // Spec #730 story 37, #1015: the Known Synonym Rows and Tips last, while the reader sees them.
  it('draws the Known Synonym Rows and Tips after the Known Idioms', async () => {
    await renderInEdition(
      <StatsSheet
        visible
        knowledge={['word', 'correction', 'idiom', 'synonymRow', 'tip']}
        stats={{
          ...progress,
          known: { word: 120, correction: 15, idiom: 8, synonymRow: 5, tip: 3 },
        }}
        onClose={() => undefined}
      />,
      'uk',
    );

    expect(screen.getByTestId('stats-known')).toHaveAccessibleName(
      'know 120 word (many) · 15 correction (many) · 8 idiom (many) · 5 synonymRow (many) · 3 tip (few)',
    );
  });

  it('draws the Known Idioms after the Known Words while Corrections are left out', async () => {
    await renderInEdition(
      <StatsSheet
        visible
        knowledge={['word', 'idiom']}
        stats={{ ...progress, known: { word: 12, correction: 3, idiom: 1, synonymRow: 0, tip: 0 } }}
        onClose={() => undefined}
      />,
      'uk',
    );

    expect(screen.getByTestId('stats-known')).toHaveAccessibleName(
      'know 12 word (many) · 1 idiom (one)',
    );
    expect(screen.queryByText(/correction/)).not.toBeOnTheScreen();
  });

  // Owner decision 19.10, #478: no count of Known Corrections while the reader sees none.
  it('draws the Known Words alone while Corrections and Idioms are left out', async () => {
    await renderInEdition(
      <StatsSheet
        visible
        knowledge={['word']}
        stats={{
          ...progress,
          known: { word: 12, correction: 3, idiom: 8, synonymRow: 0, tip: 0 },
          dueToday: 2,
        }}
        onClose={() => undefined}
      />,
      'uk',
    );

    expect(screen.getByTestId('stats-known')).toHaveAccessibleName('know 12 word (many)');
    expect(screen.queryByText(/correction|idiom/)).not.toBeOnTheScreen();
    expect(screen.getByText('due today: 2')).toBeOnTheScreen();
  });

  it('draws neither knowledge row while the knowledge counts are hidden', async () => {
    await renderInEdition(
      <StatsSheet
        visible
        knowledge="none"
        stats={{
          ...progress,
          known: { word: 4, correction: 2, idiom: 0, synonymRow: 0, tip: 0 },
          dueToday: 1,
        }}
        onClose={() => undefined}
      />,
      'uk',
    );

    expect(screen.queryByTestId('stats-known')).not.toBeOnTheScreen();
    expect(screen.queryByTestId('stats-due-today')).not.toBeOnTheScreen();
    expect(screen.getByTestId('stats-favorites')).toBeOnTheScreen();
  });

  it('counts the days by Mood in the order of the moods, leaving out a Mood never chosen', async () => {
    await renderInEdition(
      <StatsSheet
        visible
        stats={progress}
        moodDays={[
          {
            mood: {
              id: 'calm',
              name: 'calm',
              emoji: '🌿',
              reply: 'Rest.',
              rarityBand: 'whole',
              shifts: {},
            },
            days: 1,
          },
          {
            mood: {
              id: 'joyful',
              name: 'joyful',
              emoji: '☀️',
              reply: 'Shine.',
              rarityBand: 'whole',
              shifts: {},
            },
            days: 0,
          },
          {
            mood: {
              id: 'energetic',
              name: 'energetic',
              emoji: '⚡',
              reply: 'Go.',
              rarityBand: 'whole',
              shifts: {},
            },
            days: 3,
          },
        ]}
        onClose={() => undefined}
      />,
      'uk',
    );

    expect(screen.getByTestId('stats-moods')).toHaveTextContent(
      'moods: 🌿 1 day (one) · ⚡ 3 day (few)',
    );
  });

  it('draws no row of the days by Mood before a Mood is chosen', async () => {
    await renderInEdition(
      <StatsSheet
        visible
        stats={progress}
        moodDays={[
          {
            mood: {
              id: 'calm',
              name: 'calm',
              emoji: '🌿',
              reply: 'Rest.',
              rarityBand: 'whole',
              shifts: {},
            },
            days: 0,
          },
        ]}
        onClose={() => undefined}
      />,
      'uk',
    );

    expect(screen.getByTestId('stats-streak')).toBeOnTheScreen();
    expect(screen.queryByTestId('stats-moods')).not.toBeOnTheScreen();
  });
});

// On a small screen (iPhone SE) the sheet's body fills it: a swipe down there closes it too.
describe('StatsSheet on a small screen', () => {
  /** A swipe down on the sheet's body by 200 points. */
  async function swipeDown() {
    await act(() => {
      fireGestureHandler(getByGestureTestId('stats-sheet-scroll-pull'), [
        { state: State.BEGAN, translationY: 0, velocityY: 0 },
        { state: State.ACTIVE, translationY: 0, velocityY: 300 },
        { state: State.ACTIVE, translationY: 200, velocityY: 300 },
        { state: State.END, translationY: 200, velocityY: 300 },
      ]);
    });
  }

  it('closes on a swipe down on its body while its content is at the top', async () => {
    const onClose = jest.fn();
    await renderInEdition(<StatsSheet visible stats={progress} onClose={onClose} />);

    await swipeDown();

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('scrolls its content up first, staying open, while its content is scrolled down', async () => {
    const onClose = jest.fn();
    await renderInEdition(<StatsSheet visible stats={progress} onClose={onClose} />);
    await fireEvent.scroll(screen.getByTestId('stats-sheet-scroll'), {
      nativeEvent: {
        contentOffset: { x: 0, y: 120 },
        contentSize: { width: 320, height: 900 },
        layoutMeasurement: { width: 320, height: 500 },
      },
    });

    await swipeDown();

    expect(onClose).not.toHaveBeenCalled();
  });
});

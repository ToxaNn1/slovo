import { survivalMode, type GameMode } from '@slovo/core/testing';
import type { CurrentGame, GameEnd, Haptics } from '@slovo/core';
import { EditionProvider, GameEndPoster, HapticsProvider, MascotShownProvider } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import type { ComponentProps } from 'react';
import { AccessibilityInfo, Text } from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';
import { testStrings } from '../test-strings';

/** What a Game takes from the registered Game Mode it is played in. */
const inMode = ({ id, presentation = {} }: GameMode) => ({ modeId: id, presentation });

const strings = testStrings({
  game: {
    finish: {
      title: 'Finish',
      won: 'Bullseye!',
      more: 'Keep going!',
      hits: { one: '{count} of {total} hit', other: '{count} of {total} hits' },
      newBest: 'New best!',
      xp: 'XP',
      xpCount: '+{count} XP',
      best: 'Best',
    },
    finals: { toGames: 'To games', again: 'Again!', review: 'Round review' },
  },
});

const end: GameEnd = { kind: 'lives-over', played: 5, right: 2, xp: 0, newBest: false };

const game = {
  ...inMode(survivalMode),
  round: {
    number: 2,
    entryKind: 'word',
    prompt: 'open and honest',
    highlight: undefined,
    gap: undefined,
    labelKind: 'mode',
    lifeLostAfter: 200,
    form: 'pick',
    options: ['ardent', 'candid'].map((text) => ({ text, stressedVowels: [] })),
    answer: undefined,
  },
  roundsPassed: 2,
  roundLimit: 5,
  lives: 0,
  livesAtStart: 3,
  played: [],
  status: 'lost',
  end,
} satisfies CurrentGame;

const haptics: Haptics = {
  selection: jest.fn(),
  impactLight: jest.fn(),
  impactMedium: jest.fn(),
  success: jest.fn(),
  warning: jest.fn(),
};

async function renderPoster({
  ended = end,
  review = false,
  shown = true,
  best,
  onAgain = jest.fn(),
}: {
  ended?: GameEnd;
  best?: number;
  review?: ComponentProps<typeof GameEndPoster>['review'];
  shown?: boolean;
  onAgain?: () => void;
} = {}) {
  await render(
    <EditionProvider edition={{ locale: 'en' }} strings={strings}>
      <MascotShownProvider shown={shown}>
        <HapticsProvider haptics={haptics}>
          <GameEndPoster
            game={{ ...game, end: ended }}
            end={ended}
            bestResult={best}
            onAgain={onAgain}
            onToGames={jest.fn()}
            review={review}
            mascot={<Text>Game over. Nice warm-up! A line far wider than any Mascot figure.</Text>}
          />
        </HapticsProvider>
      </MascotShownProvider>
    </EditionProvider>,
  );
}

describe('GameEndPoster', () => {
  it.each([
    [0, false],
    [3, true],
  ])('shows the best result %s only once there is one (%s)', async (best, shown) => {
    await renderPoster({ best });

    expect(screen.queryByTestId('game-end-best') !== null).toBe(shown);
  });

  it.each([true, false])(
    'holds the Mascot beside the title only while the Mascot is on (%s)',
    async (shown) => {
      await renderPoster({ shown });

      expect(screen.queryByTestId('game-panel-mascot') !== null).toBe(shown);
    },
  );

  it('stands «FINISH» turned in place for a reader with the system Reduce Motion, which the system tells only after the poster arrives', async () => {
    jest.useFakeTimers();
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await renderPoster();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0);
    });

    expect(getAnimatedStyle(screen.getByTestId('game-end-finish'))).toEqual({
      transform: [{ translateX: 0 }, { rotate: '-6deg' }],
    });
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('reads the «NEW BEST!» stamp in the Edition’s language', async () => {
    await renderPoster({ ended: { ...end, newBest: true } });

    expect(screen.getByText('NEW BEST!')).toHaveProp('accessibilityLanguage', 'en');
  });

  it('heads a Game that lost its last Life like one short of its target, as the board does: «FINISH», «KEEP GOING!», the count and the XP tile', async () => {
    await renderPoster({ ended: { ...end, xp: 20 } });

    expect(screen.getByText('FINISH')).toBeOnTheScreen();
    expect(screen.getByText('KEEP GOING!')).toBeOnTheScreen();
    expect(screen.getByText('2 of 5 hits')).toBeOnTheScreen();
    expect(screen.getByTestId('game-end-xp')).toHaveTextContent('+20 XP', { exact: false });
    expect(screen.queryByText('SURVIVAL · 2/5')).toBeNull();
  });

  it('shows no XP tile for a Game that earned none, rather than «+0 XP» (app pass 06.12)', async () => {
    await renderPoster({ ended: { ...end, right: 0, xp: 0 } });

    expect(screen.queryByTestId('game-end-xp')).toBeNull();
    expect(screen.queryByText(/XP/)).toBeNull();
  });

  it('keeps «Again!» and «To games» under the scrolled poster, so a short screen shows them too (app pass 06.12)', async () => {
    await renderPoster({ review: true });
    const scrolled = screen.getByTestId('game-end-scroll');

    expect(within(scrolled).queryByTestId('game-again')).toBeNull();
    expect(within(scrolled).queryByTestId('game-to-games')).toBeNull();
    expect(
      within(screen.getByTestId('game-end-actions')).getByTestId('game-to-games'),
    ).toBeOnTheScreen();
  });

  it('draws the red ground as tall as the panel grows with its text', async () => {
    await renderPoster();

    const ground = screen.getByTestId('game-panel-ground');
    await fireEvent(ground, 'layout', { nativeEvent: { layout: { width: 393, height: 520 } } });

    expect(ground.children[0]).toHaveProp('height', 520);
  });

  it('picks the plural form of the hits by the Rounds played, as «1 of 4 hits» reads', async () => {
    await renderPoster({
      ended: { kind: 'time-up', onTarget: false, played: 4, right: 1, xp: 0, newBest: false },
    });

    expect(screen.getByText('1 of 4 hits')).toBeOnTheScreen();
  });

  it('takes the one form when a single Round was played', async () => {
    await renderPoster({
      ended: { kind: 'time-up', onTarget: true, played: 1, right: 1, xp: 0, newBest: false },
    });

    expect(screen.getByText('1 of 1 hit')).toBeOnTheScreen();
  });

  it.each<[GameEnd, number]>([
    [{ kind: 'time-up', onTarget: true, played: 1, right: 1, xp: 0, newBest: false }, 0],
    [end, 1],
  ])('takes a tap at once unless the time ran out under it (%o)', async (ended, taps) => {
    jest.useFakeTimers();
    try {
      const onAgain = jest.fn();
      await renderPoster({ ended, onAgain });

      await fireEvent.press(screen.getByTestId('game-again'));
      expect(onAgain).toHaveBeenCalledTimes(taps);

      await act(() => {
        jest.advanceTimersByTime(1000);
      });
      await fireEvent.press(screen.getByTestId('game-again'));
      expect(onAgain).toHaveBeenCalledTimes(taps + 1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows no Game Review, nor its heading, when no Round was played', async () => {
    await renderPoster({
      ended: { kind: 'time-up', onTarget: false, played: 0, right: 0, xp: 0, newBest: false },
      review: true,
    });

    expect(screen.queryByTestId('game-review')).toBeNull();
    expect(screen.queryByText('Round review')).toBeNull();
  });
});

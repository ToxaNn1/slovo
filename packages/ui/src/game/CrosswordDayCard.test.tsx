import { coreTokens, CrosswordDayCard, EditionProvider, TokensProvider } from '@slovo/ui';
import type { CrosswordDayCardState } from '@slovo/ui';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import { testStrings } from '../test-strings';

const window = Dimensions.get('window');

afterEach(() => {
  Dimensions.set({ window });
});

function card(state: CrosswordDayCardState, onPress: () => void = jest.fn()) {
  return (
    <TokensProvider tokens={coreTokens} colorScheme="light">
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <CrosswordDayCard
          title="Crossword of the day"
          kicker="New daily"
          state={state}
          onPress={onPress}
          testID="crossword"
        />
      </EditionProvider>
    </TokensProvider>
  );
}

const grid = [
  ['lit', 'lit', 'block'],
  ['cell', 'block', 'cell'],
] as const;
const start = {
  kind: 'start',
  line: '2 November, 7 × 7 · 9 words',
  action: 'Start',
  grid,
} as const;

describe('CrosswordDayCard', () => {
  it('draws its small grid beside the texts, and leaves it out at the largest text sizes', async () => {
    Dimensions.set({ window: { ...window, fontScale: 1 } });
    await render(card(start));
    expect(screen.getByTestId('crossword-grid')).toBeOnTheScreen();

    Dimensions.set({ window: { ...window, fontScale: 2 } });
    await render(card(start));
    expect(screen.queryByTestId('crossword-grid')).toBeNull();
  });

  it('reads a crossword not started as one button: its tag, name, line and action', async () => {
    const onPress = jest.fn();
    await render(card(start, onPress));

    const button = screen.getByRole('button', {
      name: 'New daily. Crossword of the day. 2 November, 7 × 7 · 9 words. Start',
    });
    expect(screen.getByText('2 November, 7 × 7 · 9 words')).toBeOnTheScreen();
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  // Spec #2747: VoiceOver read the bar of the Words solved as nothing.
  it('shows a started crossword as the Words solved of all, and names their count', async () => {
    await render(
      card({
        kind: 'resume',
        line: '2 November',
        action: 'Continue',
        solved: 3,
        total: 9,
        progress: '3 of 9 words solved',
        grid,
      }),
    );

    expect(
      screen.getByRole('button', {
        name: 'New daily. Crossword of the day. 2 November. 3 of 9 words solved. Continue',
      }),
    ).toBeOnTheScreen();
    expect(screen.getByText('Continue')).toBeOnTheScreen();
  });

  it('draws a solved crossword as its grid of cells and blocks, the mark and the time', async () => {
    await render(
      card({
        kind: 'solved',
        mark: '✓ Solved',
        result: 'in 4 min',
        grid: [
          [true, false],
          [true, true],
        ],
      }),
    );

    expect(
      screen.getByRole('button', {
        name: 'Crossword of the day. ✓ Solved. in 4 min',
      }),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('crossword-cell-0-0')).toBeOnTheScreen();
    expect(screen.getByTestId('crossword-block-0-1')).toBeOnTheScreen();
    expect(screen.getByTestId('crossword-cell-1-1')).toBeOnTheScreen();
    expect(screen.getByText('in 4 min')).toBeOnTheScreen();
  });

  it('leaves the time line out of a solved record without a time', async () => {
    await render(card({ kind: 'solved', mark: '✓ Solved', result: undefined, grid: [[true]] }));

    expect(
      screen.getByRole('button', { name: 'Crossword of the day. ✓ Solved' }),
    ).toBeOnTheScreen();
  });
});

import { AnswerCard, EditionProvider } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { testStrings } from '../test-strings';
import { fontScaleCap, typeRoles } from '../tokens';

const strings = testStrings({
  game: {
    round: {
      answerCard: {
        right: 'Spot on!',
        wrong: 'Close. Next one.',
        wrongNote: 'Now you know.',
        next: 'Next →',
      },
    },
  },
});

async function renderCard(right: boolean, line: string | undefined, onNext = jest.fn()) {
  await render(
    <EditionProvider edition={{ locale: 'en' }} strings={strings}>
      <AnswerCard right={right} line={line} onNext={onNext} />
    </EditionProvider>,
  );
  return onNext;
}

describe('AnswerCard', () => {
  it('heads a right answer with its verdict and the explanation line under it', async () => {
    await renderCard(true, 'open and honest');

    expect(screen.getByRole('header')).toHaveTextContent('Spot on!');
    expect(screen.getByTestId('game-answer-card-line')).toHaveTextContent('open and honest');
  });

  it('tells VoiceOver the verdict and the line as the card shows', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await renderCard(false, 'open and honest');
    expect(announce).toHaveBeenCalledWith('Close. Next one. open and honest');
    announce.mockRestore();
  });

  it('heads a wrong answer with its own verdict', async () => {
    await renderCard(false, 'open and honest');

    expect(screen.getByRole('header')).toHaveTextContent('Close. Next one.');
    expect(screen.getByTestId('game-answer-card-note')).toHaveTextContent('Now you know.');
  });

  it('shows no line when there is nothing to explain', async () => {
    await renderCard(true, undefined);

    expect(screen.queryByTestId('game-answer-card-line')).toBeNull();
  });

  it('holds four whole lines, and cuts a longer explanation in the middle of its fifth', async () => {
    await renderCard(true, 'open and honest');

    const { maxHeight } = StyleSheet.flatten(
      screen.getByTestId('game-answer-card-scroll').props['style'],
    ) as { maxHeight: number };
    // Jest's phone sets its text larger than the cap of the role.
    const line = typeRoles.answerExplanation.lineHeight * fontScaleCap.text;
    expect(maxHeight / line).toBeGreaterThan(4.4);
    expect(maxHeight / line).toBeLessThan(4.6);
  });

  it('moves on with «Next →»', async () => {
    const onNext = await renderCard(false, 'open and honest');

    await fireEvent.press(screen.getByRole('button', { name: 'Next →' }));

    expect(onNext).toHaveBeenCalledTimes(1);
  });
});

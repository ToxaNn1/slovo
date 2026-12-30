import type { Haptics, WordCardModel } from '@slovo/core';
import {
  EditionProvider,
  FlashcardsEnd,
  FlashcardsGuide,
  FlashcardsPlay,
  HapticsProvider,
  UndoToastProvider,
} from '@slovo/ui';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import { testStrings } from '../test-strings';

const strings = testStrings({
  wordCard: {
    stress: 'stress on {vowels}',
    stressOr: 'or',
    example: '“{text}”',
    partsOfSpeech: { adjective: { short: 'adj.', full: 'adjective' } },
  },
  knowledge: {
    known: 'Known',
    unknown: 'Unknown',
    swipe: {
      edges: { known: 'KNOW', unknown: "DON'T KNOW" },
      stamps: { known: '✓ KNOW', unknown: '✗ NEW' },
      toasts: { known: 'Marked: known', unknown: 'Marked: unknown' },
      undo: 'Undo',
    },
  },
  game: {
    finish: { title: 'Finish' },
    exit: { label: 'Leave' },
    round: { progressLabel: '{passed} of {total}', lives: '{count} of {total}' },
    flashcards: {
      progress: 'Cards · {at}/{total}',
      progressLabel: 'Card {at} of {total}',
      flip: 'Tap to see the meaning',
      flipHint: 'Shows the meaning',
      flipAction: 'Flip the card',
      answers: { unknown: "Don't know", known: 'Know' },
      guide: {
        skip: 'Skip',
        next: 'Next',
        start: 'Start',
        stepLabel: 'Step {step} of {total}',
        steps: { flip: 'Tap to flip', known: 'Right: know', unknown: "Left: don't know" },
        example: { lemma: 'ca\u0301ndid', meaning: 'Open and honest.' },
      },
      end: {
        known: 'Know',
        unknown: "Don't know",
        unknownList: 'Repeat',
        again: { one: 'Repeat {count} word', other: 'Repeat these {count}' },
      },
    },
  },
});

const haptics: Haptics = {
  selection: jest.fn(),
  impactLight: jest.fn(),
  impactMedium: jest.fn(),
  success: jest.fn(),
  warning: jest.fn(),
};

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const card: WordCardModel = {
  kind: 'word',
  wordId: 'w1',
  lemma: 'ca\u0301ndid',
  stressedVowels: ['a'],
  partOfSpeech: 'adjective',
  gender: undefined,
  primaryDefinition: 'Open and honest.',
  example: { text: 'A candid answer.' },
  synonyms: [],
  antonyms: [],
  registers: [],
  region: undefined,
  history: undefined,
  categoryId: 'nature',
  categoryName: 'Nature',
  details: undefined,
  linkedCorrections: [],
  synonymRow: undefined,
  sourceNames: [],
};

async function renderCard({ flipped, open = true }: { flipped: boolean; open?: boolean }) {
  const onFlip = jest.fn();
  const onAnswer = jest.fn();
  const shown = (state: { flipped: boolean; turn: number }) => (
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={metrics}>
        <HapticsProvider haptics={haptics}>
          <EditionProvider edition={{ locale: 'en' }} strings={strings}>
            <UndoToastProvider>
              <FlashcardsPlay
                card={card}
                turn={state.turn}
                at={3}
                total={15}
                flipped={state.flipped}
                onFlip={onFlip}
                onAnswer={onAnswer}
                onExit={() => undefined}
              />
            </UndoToastProvider>
          </EditionProvider>
        </HapticsProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
  await render(shown({ flipped, turn: 0 }));
  if (open) {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(400);
    });
  }
  return {
    onFlip,
    onAnswer,
    show: (state: { flipped: boolean; turn: number }) => screen.rerender(shown(state)),
  };
}

async function renderEnd(unknown: { id: string; lemma: string }[]) {
  const onAgain = jest.fn();
  const onAway = jest.fn();
  await render(
    <EditionProvider edition={{ locale: 'en' }} strings={strings}>
      <FlashcardsEnd
        known={3}
        unknown={unknown}
        away={{ label: 'To the list', onPress: onAway }}
        onAgain={onAgain}
        mascot={null}
      />
    </EditionProvider>,
  );
  return { onAgain, onAway };
}

/** A finger that swipes the card aside and lets go. */
async function swipe(distance: number) {
  await act(async () => {
    fireGestureHandler(getByGestureTestId('entry-card-side-swipe'), [
      { state: State.BEGAN, translationX: 0, velocityX: 0 },
      { state: State.ACTIVE, translationX: Math.sign(distance) * 8, velocityX: 0 },
      { state: State.ACTIVE, translationX: distance, velocityX: 0 },
      { state: State.END, translationX: distance, velocityX: 0 },
    ]);
    await jest.advanceTimersByTimeAsync(500);
  });
}

describe('FlashcardsPlay', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  // A fast double tap on the guide's «Почати» marked or flipped the first card (release look 29.12).
  it('takes no tap as the deal comes up, and every tap after', async () => {
    const { onFlip, onAnswer } = await renderCard({ flipped: false, open: false });
    const tapBoth = async () => {
      await fireEvent.press(screen.getByTestId('flashcards-front'));
      await fireEvent.press(screen.getByRole('button', { name: 'Know' }));
      await act(async () => {
        await jest.advanceTimersByTimeAsync(500);
      });
    };
    await tapBoth();
    expect(onFlip).not.toHaveBeenCalled();
    expect(onAnswer).not.toHaveBeenCalled();

    await tapBoth();
    expect(onFlip).toHaveBeenCalledTimes(1);
    expect(onAnswer.mock.calls).toEqual([['known']]);
  });

  it('answers a flipped card known by a swipe right and unknown by a swipe left', async () => {
    const right = await renderCard({ flipped: true });
    await swipe(200);
    expect(right.onAnswer.mock.calls).toEqual([['known']]);
    await screen.unmount();

    const left = await renderCard({ flipped: true });
    await swipe(-200);
    expect(left.onAnswer.mock.calls).toEqual([['unknown']]);
  });

  it('answers the front known by a swipe right, with no flip', async () => {
    const { onAnswer, onFlip } = await renderCard({ flipped: false });
    await swipe(200);
    expect(onAnswer.mock.calls).toEqual([['known']]);
    expect(onFlip).not.toHaveBeenCalled();
  });

  it('turns the front to its meaning by a swipe left, and answers nothing', async () => {
    const { onAnswer, onFlip } = await renderCard({ flipped: false });
    await swipe(-200);
    expect(onFlip).toHaveBeenCalledTimes(1);
    expect(onAnswer).not.toHaveBeenCalled();
    // The card is back in its place, ready for its answer.
    await swipe(200);
    expect(onAnswer.mock.calls).toEqual([['known']]);
  });

  it('answers a flipped card by its buttons, once', async () => {
    const { onAnswer, onFlip } = await renderCard({ flipped: true });

    await fireEvent.press(screen.getByRole('button', { name: "Don't know" }));
    await fireEvent.press(screen.getByRole('button', { name: 'Know' }));
    expect(onAnswer.mock.calls).toEqual([['unknown']]);
    expect(onFlip).not.toHaveBeenCalled();
  });

  it('answers the front known by its button, once, with no flip', async () => {
    const { onAnswer, onFlip } = await renderCard({ flipped: false });

    const known = screen.getByRole('button', { name: 'Know' });
    expect(known.props['accessibilityHint']).toBeUndefined();
    await fireEvent.press(known);
    await fireEvent.press(known);
    expect(onAnswer.mock.calls).toEqual([['known']]);
    expect(onFlip).not.toHaveBeenCalled();
  });

  it('answers the front known by its VoiceOver action, which offers no unknown', async () => {
    const { onAnswer } = await renderCard({ flipped: false });

    const front = screen.getByTestId('flashcards-front');
    const actions = front.props['accessibilityActions'] as { name: string }[];
    expect(actions.map(({ name }) => name)).toEqual(['activate', 'flip', 'known']);
    await fireEvent(front, 'accessibilityAction', { nativeEvent: { actionName: 'known' } });
    expect(onAnswer.mock.calls).toEqual([['known']]);
  });

  it('takes no second tap on its known button for the next card as it comes in', async () => {
    const { onAnswer, show } = await renderCard({ flipped: false });
    await fireEvent.press(screen.getByRole('button', { name: 'Know' }));
    await show({ flipped: false, turn: 1 });
    await fireEvent.press(screen.getByRole('button', { name: 'Know' }));
    expect(onAnswer).toHaveBeenCalledTimes(1);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(400);
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Know' }));
    expect(onAnswer).toHaveBeenCalledTimes(2);
  });

  it('turns the card to its meaning by unknown on the front, and says so to VoiceOver', async () => {
    const { onAnswer, onFlip } = await renderCard({ flipped: false });

    const unknown = screen.getByRole('button', { name: "Don't know" });
    expect(unknown).toHaveProp('accessibilityHint', 'Shows the meaning');
    await fireEvent.press(unknown);
    expect(onFlip).toHaveBeenCalledTimes(1);
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('takes no answer from a second tap on a button until the card has turned over', async () => {
    const { onAnswer, show } = await renderCard({ flipped: false });

    await fireEvent.press(screen.getByRole('button', { name: "Don't know" }));
    await show({ flipped: true, turn: 0 });
    await fireEvent.press(screen.getByRole('button', { name: 'Know' }));
    expect(onAnswer).not.toHaveBeenCalled();

    await act(async () => {
      await jest.advanceTimersByTimeAsync(400);
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Know' }));
    expect(onAnswer.mock.calls).toEqual([['known']]);
  });

  it('says to VoiceOver what a button brought: the meaning, then the next card', async () => {
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
    said.mockClear();
    const { show } = await renderCard({ flipped: false });
    expect(said).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: "Don't know" }));
    expect(said).toHaveBeenLastCalledWith('Open and honest.', { queue: true });

    await show({ flipped: false, turn: 1 });
    expect(said).toHaveBeenLastCalledWith(expect.stringContaining('Card 4 of 15'), {
      queue: true,
    });
  });

  it('shows the Lemma alone on the front, with no meaning, and flips on a tap or by its action', async () => {
    const { onFlip } = await renderCard({ flipped: false });

    expect(screen.getByText('Cards · 4/15')).toBeOnTheScreen();
    expect(screen.queryByText('Open and honest.', { includeHiddenElements: true })).toBeNull();
    const front = screen.getByTestId('flashcards-front');
    expect(front).toHaveProp('accessibilityLabel', expect.stringContaining('stress on a'));
    expect(front).toHaveProp('accessibilityHint', 'Shows the meaning');
    expect(screen.getByTestId('flashcards-progress')).toHaveProp(
      'accessibilityLabel',
      'Card 4 of 15',
    );

    await fireEvent.press(front);
    await fireEvent(front, 'accessibilityAction', { nativeEvent: { actionName: 'flip' } });
    expect(onFlip).toHaveBeenCalledTimes(2);
  });

  it('shows the meaning and the Example on the back, and answers by its actions with no undo toast', async () => {
    const { onAnswer } = await renderCard({ flipped: true });

    expect(screen.getByText('Open and honest.')).toBeOnTheScreen();
    expect(screen.getByTestId('flashcards-example')).toHaveTextContent(/A candid answer\./);

    await fireEvent(screen.getByTestId('word-lemma'), 'accessibilityAction', {
      nativeEvent: { actionName: 'unknown' },
    });
    expect(onAnswer.mock.calls).toEqual([['unknown']]);
    expect(screen.queryByText('Marked: unknown')).toBeNull();
  });
});

describe('FlashcardsGuide', () => {
  const renderGuide = async () => {
    const onDone = jest.fn();
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <EditionProvider edition={{ locale: 'en' }} strings={strings}>
          <FlashcardsGuide onDone={onDone} />
        </EditionProvider>
      </SafeAreaProvider>,
    );
    return onDone;
  };

  it('goes through its three steps, and only the last button closes it', async () => {
    const onDone = await renderGuide();

    expect(screen.getByRole('header', { name: 'Tap to flip' })).toBeOnTheScreen();
    expect(screen.getByLabelText('Step 1 of 3')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    // A fast second tap skips no step.
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('header', { name: 'Right: know' })).toBeOnTheScreen();
    await act(async () => {
      await new Promise((done) => setTimeout(done, 450));
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('header', { name: "Left: don't know" })).toBeOnTheScreen();
    expect(screen.getByLabelText('Step 3 of 3')).toBeOnTheScreen();
    expect(onDone).not.toHaveBeenCalled();

    await act(async () => {
      await new Promise((done) => setTimeout(done, 450));
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Start' }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('closes from its first step by «Skip», and hides its picture from VoiceOver', async () => {
    const onDone = await renderGuide();

    expect(screen.queryByRole('button', { name: 'Know' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Skip' }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe('FlashcardsEnd', () => {
  it('counts both answers, lists the unknown Lemmas and offers to repeat them', async () => {
    const { onAgain, onAway } = await renderEnd([
      { id: 'w1', lemma: 'candid' },
      { id: 'w2', lemma: 'ardent' },
    ]);

    expect(screen.getByText('FINISH')).toBeOnTheScreen();
    expect(screen.getByTestId('flashcards-known')).toHaveProp('accessibilityLabel', 'Know: 3');
    expect(screen.getByTestId('flashcards-unknown')).toHaveProp(
      'accessibilityLabel',
      "Don't know: 2",
    );
    expect(screen.getByText('Candid')).toBeOnTheScreen();
    expect(screen.getByText('Ardent')).toBeOnTheScreen();

    await fireEvent.press(screen.getByText('Repeat these 2'));
    expect(onAgain).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByText('To the list'));
    expect(onAway).toHaveBeenCalledTimes(1);
  });

  it('names a single unknown Word in the singular', async () => {
    await renderEnd([{ id: 'w1', lemma: 'candid' }]);

    expect(screen.getByText('Repeat 1 word')).toBeOnTheScreen();
  });

  it('offers only the way out when every card was known', async () => {
    await renderEnd([]);

    expect(screen.getByText('To the list')).toBeOnTheScreen();
    expect(screen.queryByText('Repeat')).toBeNull();
    expect(screen.queryByTestId('flashcards-again')).toBeNull();
  });
});

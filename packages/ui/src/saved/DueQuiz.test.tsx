import { STRESS_MARK, type DueQuestion, type Haptics } from '@slovo/core';
import { DueQuizCard, DueQuizSheet, EditionProvider, HapticsProvider } from '@slovo/ui';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen, userEvent, within } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import type { ReactElement } from 'react';
import { getAnimatedStyle } from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { testStrings } from '../test-strings';
import { dueQuiz } from '../tokens';

const strings = testStrings({
  learning: {
    dueQuiz: {
      title: 'Check yourself',
      count: { one: '{count} word today', other: '{count} words today' },
      start: 'Start',
      cardLabel: 'Check yourself, {count}',
      progress: '{index} of {count}',
      question: 'What does it mean?',
      options: { first: 'A', second: 'B', third: 'C' },
      optionLabel: '{option}, {meaning}',
      answered: { right: 'Right', wrong: 'Wrong' },
      next: 'Next',
      done: 'Done',
      cancel: 'Cancel',
      result: {
        allRight: {
          single: 'Spot on: you know it.',
          both: 'Spot on: you know both.',
          many: { one: 'Spot on: all {count}.', other: 'Spot on: all {count}.' },
        },
        partial: 'Checked: {known} of {count}.',
      },
    },
  },
  ownWords: { one: 'My word' },
  game: { round: { correct: 'Right one', chosen: 'Your pick' } },
  wordCard: { stress: 'stress on {vowels}', stressOr: 'or' },
});

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const haptics: Haptics = {
  selection: jest.fn(),
  impactLight: jest.fn(),
  impactMedium: jest.fn(),
  success: jest.fn(),
  warning: jest.fn(),
};

/** Two Words due: the right meaning second, then first. */
const questions: readonly DueQuestion[] = [
  {
    kind: 'word',
    wordId: 'w1',
    lemma: 'meek',
    stressedVowels: [],
    meanings: ['A cloud.', 'Quiet and gentle.', 'A coin.'],
    right: 1,
  },
  {
    kind: 'word',
    wordId: 'w2',
    lemma: 'gaunt',
    stressedVowels: [],
    meanings: ['Lean and haggard.', 'A bird.', 'A song.'],
    right: 0,
  },
];

/** A tap, its touch stamped with the test's clock as a phone stamps it (or at `event`'s time). */
function press(
  element: Parameters<typeof fireEvent.press>[0],
  event?: { nativeEvent: { timestamp: number } },
) {
  return fireEvent.press(element, event ?? { nativeEvent: { timestamp: performance.now() } });
}

async function renderInEdition(element: ReactElement) {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <HapticsProvider haptics={haptics}>{element}</HapticsProvider>
      </EditionProvider>
    </SafeAreaProvider>,
  );
}

async function renderSheet(asked: readonly DueQuestion[] = questions) {
  const onAnswer = jest.fn();
  const onDone = jest.fn();
  const onClose = jest.fn();
  await renderInEdition(
    <DueQuizSheet
      visible
      questions={asked}
      onAnswer={onAnswer}
      onDone={onDone}
      onClose={onClose}
    />,
  );
  return { onAnswer, onDone, onClose };
}

describe('DueQuizCard', () => {
  it('says how many Words it asks today and starts on «Start»', async () => {
    const onStart = jest.fn();
    await renderInEdition(<DueQuizCard count={3} onStart={onStart} />);

    expect(screen.getByLabelText('Check yourself, 3 words today')).toBeVisible();
    await press(screen.getByRole('button', { name: 'Start' }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('stands «Start» 48 tall, as the board does', async () => {
    await renderInEdition(<DueQuizCard count={3} onStart={jest.fn()} />);

    expect(screen.getByTestId('due-quiz-start-face')).toHaveStyle({ minHeight: 48 });
  });

  it('keeps the text clear of a count of two digits, which stays its size at larger text', async () => {
    await renderInEdition(<DueQuizCard count={22} onStart={jest.fn()} />);

    expect(screen.getByTestId('due-quiz-card')).toHaveStyle({
      paddingRight: dueQuiz.count.wideRoom,
    });
    expect(screen.getByText('22', { includeHiddenElements: true })).toHaveProp(
      'allowFontScaling',
      false,
    );
  });
});

/** How long a new Word's meanings, or «Next» once it shows, take no tap, in milliseconds. */
const HOLD = 400;

/** Reads `performance.now` from a clock of the test's own; the call returned moves it on. */
function clock(): (ms: number) => void {
  let now = 1_000;
  jest.spyOn(performance, 'now').mockImplementation(() => now);
  return (ms) => {
    now += ms;
  };
}

describe('DueQuizSheet', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('writes the Lemma with its Stress, which VoiceOver names', async () => {
    const [meek, gaunt] = questions;
    if (meek?.kind !== 'word' || gaunt === undefined) throw new Error('two questions');
    await renderSheet([{ ...meek, lemma: `me${STRESS_MARK}ek`, stressedVowels: ['e'] }, gaunt]);

    expect(screen.getByTestId('due-quiz-lemma')).toHaveTextContent(`Me${STRESS_MARK}ek`);
    expect(screen.getByRole('header', { name: 'Meek, stress on e' })).toBeOnTheScreen();
  });

  it('writes an Own Word as the reader wrote it, with no Stress to name', async () => {
    await renderSheet([
      {
        kind: 'ownWord',
        ownWordId: 'own-1',
        text: 'nightstand',
        meanings: ['A cloud.', 'By the bed.', 'A coin.'],
        right: 1,
      },
    ]);

    expect(screen.getByTestId('due-quiz-lemma')).toHaveTextContent('Nightstand');
    expect(screen.getByRole('header', { name: 'Nightstand' })).toBeOnTheScreen();
    // The plate says whose word it is, in place of the quiz's own title.
    expect(screen.getByText('My word')).toBeOnTheScreen();
    expect(screen.queryByText('Check yourself')).toBeNull();
  });

  it('asks the first Word: its place, its Lemma, the question and three meanings', async () => {
    await renderSheet();

    expect(screen.getByText('1 of 2')).toBeVisible();
    expect(screen.getByRole('header', { name: 'Meek' })).toBeOnTheScreen();
    expect(screen.getByText('What does it mean?')).toBeVisible();
    expect(screen.getByLabelText('A, A cloud.')).toBeVisible();
    expect(screen.getByLabelText('B, Quiet and gentle.')).toBeVisible();
    expect(screen.getByLabelText('C, A coin.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
  });

  it('takes the first pick as the answer and lights the right meaning', async () => {
    const { onAnswer } = await renderSheet();

    await press(screen.getByLabelText('B, Quiet and gentle.'));
    await press(screen.getByLabelText('A, A cloud.'));

    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith(questions[0], 1);
    expect(screen.getByTestId('due-quiz-option-1-check')).toBeTruthy();
    expect(screen.queryByTestId('due-quiz-option-0-cross')).toBeNull();
  });

  it('strikes a wrong pick and lights the right one too', async () => {
    const { onAnswer } = await renderSheet();

    await press(screen.getByLabelText('A, A cloud.'));

    expect(onAnswer).toHaveBeenCalledWith(questions[0], 0);
    expect(screen.getByTestId('due-quiz-option-0-cross')).toBeTruthy();
    expect(screen.getByTestId('due-quiz-option-1-check')).toBeTruthy();
  });

  it('keeps the answer in the options for VoiceOver, none read as dimmed or taking a second pick', async () => {
    await renderSheet();

    await press(screen.getByLabelText('A, A cloud.'));

    expect(screen.getByTestId('due-quiz-option-0')).toHaveAccessibleName('A, A cloud., Your pick');
    expect(screen.getByTestId('due-quiz-option-1')).toHaveAccessibleName(
      'B, Quiet and gentle., Right one',
    );
    expect(screen.getByTestId('due-quiz-option-2')).toHaveAccessibleName('C, A coin.');
    await userEvent.setup().press(screen.getByTestId('due-quiz-option-2'));
    expect(screen.getByTestId('due-quiz-option-2')).toHaveAccessibleName('C, A coin.');
    for (const option of [0, 1, 2])
      expect(screen.getByTestId(`due-quiz-option-${String(option)}`)).toBeEnabled();
  });

  it('moves on with «Next» and ends with «Done», telling how many were right', async () => {
    const wait = clock();
    const { onDone } = await renderSheet();

    await press(screen.getByLabelText('A, A cloud.'));
    wait(HOLD);
    await press(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('2 of 2')).toBeVisible();
    expect(screen.getByRole('header', { name: 'Gaunt' })).toBeOnTheScreen();

    wait(HOLD);
    await press(screen.getByLabelText('A, Lean and haggard.'));
    wait(HOLD);
    await press(screen.getByRole('button', { name: 'Done' }));

    expect(onDone).toHaveBeenCalledWith('Checked: 1 of 2.');
  });

  /** How opaque a fade of the sheet is drawn now, on the UI thread. */
  function opacityOf(testID: string): number {
    const { opacity } = getAnimatedStyle(
      screen.getByTestId(testID, { includeHiddenElements: true }),
    ) as { opacity: number };
    return opacity;
  }

  /** Lets `ms` of the motion run, the frames on the faked timers. */
  async function lasts(ms: number) {
    await act(() => {
      jest.advanceTimersByTime(ms);
    });
  }

  it('draws the next Word unseen beside the one asked, and cross-fades them on «Next»', async () => {
    jest.useFakeTimers();
    try {
      await renderSheet();

      // Drawn already, so «Next» only swaps what is shown, but neither seen nor read.
      expect(opacityOf('due-quiz-word-w2')).toBe(0);
      expect(screen.queryByRole('header', { name: 'Gaunt' })).toBeNull();
      expect(screen.queryByLabelText('A, Lean and haggard.')).toBeNull();

      await press(screen.getByLabelText('A, A cloud.'));
      await lasts(HOLD);
      await press(screen.getByRole('button', { name: 'Next' }));
      await lasts(dueQuiz.fade.duration / 2);

      // Halfway: no frame swaps the Words at once.
      expect(opacityOf('due-quiz-word-w2')).toBeGreaterThan(0);
      expect(opacityOf('due-quiz-word-w2')).toBeLessThan(1);
      expect(opacityOf('due-quiz-word-w1')).toBeGreaterThan(0);

      await lasts(dueQuiz.fade.duration);
      expect(opacityOf('due-quiz-word-w2')).toBe(1);
      expect(opacityOf('due-quiz-word-w1')).toBe(0);
      expect(screen.getByRole('header', { name: 'Gaunt' })).toBeOnTheScreen();
      expect(screen.queryByRole('header', { name: 'Meek' })).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('fades «Next» in once a meaning is picked, in the room it kept', async () => {
    jest.useFakeTimers();
    try {
      await renderSheet();

      expect(opacityOf('due-quiz-next-fade')).toBe(0);
      expect(
        screen.getByTestId('due-quiz-next', { includeHiddenElements: true }),
      ).toBeOnTheScreen();
      await press(screen.getByLabelText('A, A cloud.'));
      await lasts(dueQuiz.fade.duration / 2);
      expect(opacityOf('due-quiz-next-fade')).toBeGreaterThan(0);
      expect(opacityOf('due-quiz-next-fade')).toBeLessThan(1);

      await lasts(dueQuiz.fade.duration);
      expect(opacityOf('due-quiz-next-fade')).toBe(1);
      expect(screen.getByRole('button', { name: 'Next' })).toBeOnTheScreen();
    } finally {
      jest.useRealTimers();
    }
  });

  it('praises every answer right', async () => {
    const wait = clock();
    const { onDone } = await renderSheet(questions.slice(0, 1));

    await press(screen.getByLabelText('B, Quiet and gentle.'));
    wait(HOLD);
    await press(screen.getByRole('button', { name: 'Done' }));

    expect(onDone).toHaveBeenCalledWith('Spot on: you know it.');
  });

  it('answers no Word with a fast second tap on «Next»: the next Word waits for a tap of its own', async () => {
    const wait = clock();
    const { onAnswer } = await renderSheet();

    await press(screen.getByLabelText('A, A cloud.'));
    wait(HOLD);
    await press(screen.getByRole('button', { name: 'Next' }));
    wait(50);
    await press(screen.getByLabelText('A, Lean and haggard.'));

    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(screen.getByText('2 of 2')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();

    wait(HOLD);
    await press(screen.getByLabelText('A, Lean and haggard.'));
    expect(onAnswer).toHaveBeenCalledTimes(2);
  });

  it('answers no Word with a second tap made fast after «Next», however late the app takes it', async () => {
    const wait = clock();
    const { onAnswer } = await renderSheet();
    const touchAt = (timestamp: number) => ({ nativeEvent: { timestamp } });

    await press(screen.getByLabelText('A, A cloud.'), touchAt(1_000));
    wait(HOLD);
    await press(screen.getByRole('button', { name: 'Next' }), touchAt(2_000));
    // The phone was busy: the tap made 180 ms after «Next» reaches the app after the hold.
    wait(HOLD * 2);
    await press(screen.getByLabelText('A, Lean and haggard.'), touchAt(2_180));

    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();

    await press(screen.getByLabelText('A, Lean and haggard.'), touchAt(2_000 + HOLD));
    expect(onAnswer).toHaveBeenCalledTimes(2);
  });

  it('takes no «Next» from a fast second tap on a meaning, as it shows up', async () => {
    const wait = clock();
    await renderSheet();

    await press(screen.getByLabelText('A, A cloud.'));
    wait(50);
    await press(screen.getByRole('button', { name: 'Next' }));

    expect(screen.getByText('1 of 2')).toBeVisible();
  });

  it('tells «Done» once, however fast it is tapped again', async () => {
    const wait = clock();
    const { onDone } = await renderSheet(questions.slice(0, 1));

    await press(screen.getByLabelText('B, Quiet and gentle.'));
    wait(HOLD);
    await press(screen.getByRole('button', { name: 'Done' }));
    await press(screen.getByRole('button', { name: 'Done' }));

    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('closes on «Cancel»', async () => {
    const { onClose, onDone } = await renderSheet();

    await press(screen.getByRole('button', { name: 'Cancel' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
  });

  describe('on a short screen (iPhone SE)', () => {
    const window = Dimensions.get('window');
    afterEach(() => {
      Dimensions.set({ window });
    });

    it('puts «Next» where «Cancel» was, outside the scrolling content, and «Cancel» in an X at the top', async () => {
      Dimensions.set({ window: { ...window, width: 375, height: 667 } });
      const { onClose } = await renderSheet();

      expect(screen.queryByTestId('due-quiz-cancel')).toBeNull();
      expect(
        within(screen.getByTestId('due-quiz-content')).queryByTestId('due-quiz-next', {
          includeHiddenElements: true,
        }),
      ).toBeNull();
      expect(
        screen.getByTestId('due-quiz-next', { includeHiddenElements: true }),
      ).toBeOnTheScreen();

      await press(screen.getByRole('button', { name: 'Cancel' }));
      expect(screen.getByTestId('due-quiz-close')).toBeOnTheScreen();
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('keeps «Next» in the content and the «Cancel» button last on a tall screen', async () => {
      Dimensions.set({ window: { ...window, width: 440, height: 956 } });
      await renderSheet();

      expect(screen.queryByTestId('due-quiz-close')).toBeNull();
      expect(screen.getByTestId('due-quiz-cancel')).toBeOnTheScreen();
      expect(
        within(screen.getByTestId('due-quiz-content')).getByTestId('due-quiz-next', {
          includeHiddenElements: true,
        }),
      ).toBeOnTheScreen();
    });
  });

  it('pops the right meaning slightly, never below its own pop', async () => {
    jest.useFakeTimers();
    try {
      await renderSheet();

      await press(screen.getByLabelText('B, Quiet and gentle.'));
      const scales: number[] = [];
      for (let at = 0; at < dueQuiz.pop.duration; at += 20) {
        await lasts(20);
        scales.push(scaleOf('due-quiz-option-1-motion'));
      }

      expect(Math.min(...scales)).toBeGreaterThanOrEqual(dueQuiz.pop.from);
      expect(Math.min(...scales)).toBeLessThan(1);
      expect(Math.max(...scales)).toBeLessThanOrEqual(dueQuiz.pop.peak);
    } finally {
      jest.useRealTimers();
    }
  });
});

/** The scale an option's motion holds now, on the UI thread. */
function scaleOf(testID: string): number {
  const style: unknown = getAnimatedStyle(screen.getByTestId(testID));
  const transform =
    typeof style === 'object' && style !== null && 'transform' in style
      ? style.transform
      : undefined;
  const scales = Array.isArray(transform)
    ? transform.flatMap((each: unknown) =>
        typeof each === 'object' &&
        each !== null &&
        'scale' in each &&
        typeof each.scale === 'number'
          ? [each.scale]
          : [],
      )
    : [];
  return scales[0] ?? Number.NaN;
}

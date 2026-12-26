import { guessWord, type PlayingGame } from '@slovo/core/testing';
import type {
  CurrentGame,
  DueQuestion,
  GameEnd,
  Haptics,
  QuickQuestionAnswer,
  QuickQuestionRound as AskedRound,
  RoundAnswer,
} from '@slovo/core';
import {
  DueQuizSheet,
  EditionProvider,
  GameEndPoster,
  GameRound,
  HapticsProvider,
  InterfaceSoundsProvider,
  QuickQuestionRound,
} from '@slovo/ui';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState, type ReactElement } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { testStrings } from '../test-strings';

// The feedback policy of an answer, pinned once across the three surfaces that take one, the Game,
// the Quick Question and the Due Quiz, and of the Game's end: what the reader hears and feels.

const strings = testStrings({
  game: {
    round: {
      header: '{mode} · {n}/{total}',
      answerCard: { right: 'Spot on!', wrong: 'Close. Next one will land.', next: 'Next →' },
      banner: {
        right: ['Spot on!'],
        wrong: 'Miss',
        lastLife: 'No Lives left',
        answer: 'Close. The right one: {answer}',
      },
      progress: '{passed} / {total}',
      progressLabel: 'Rounds passed: {passed} of {total}',
      passed: 'Passed: {passed}',
      passedLabel: 'Rounds passed: {passed}',
      lives: 'Lives: {count} of {total}',
      highlight: 'Marked: {text}',
      gap: { label: 'Which word is missing?', voiceOver: 'gap' },
      correct: 'Right',
      chosen: 'Your choice',
      optionKeys: 'ABCD',
      synonymRow: { label: 'Synonyms', prompt: 'What is a synonym of “{dominant}”?' },
      tip: { label: 'Tip' },
      prompts: { meaning: '“{word}” means…', instead: 'instead of “{wrong}”' },
    },
    exit: {
      label: 'Leave the Game',
      title: 'Leave?',
      message: 'The Game ends.',
      confirm: 'Leave',
      cancel: 'Play on',
    },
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
  learning: {
    dueQuiz: {
      title: 'Check yourself',
      progress: '{index} of {count}',
      question: 'What does it mean?',
      options: { first: 'A', second: 'B', third: 'C' },
      optionLabel: '{option}, {meaning}',
      answered: { right: 'Right', wrong: 'Wrong' },
      next: 'Next',
      done: 'Done',
      cancel: 'Cancel',
    },
  },
  wordCard: {
    stress: 'stress on {vowels}',
    stressOr: 'or',
    example: '{text}',
    exampleAuthor: '{author}',
  },
});

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

/** Every sound and haptic played, in order. */
let heard: string[] = [];
let felt: string[] = [];

const feel = (haptic: string) => () => {
  felt.push(haptic);
};
const haptics: Haptics = {
  selection: feel('selection'),
  impactLight: feel('impactLight'),
  impactMedium: feel('impactMedium'),
  success: feel('success'),
  warning: feel('warning'),
};
const sounds = {
  play: (sound: string) => {
    heard.push(sound);
  },
};

/** Long enough for the Life's haptic after a wrong answer and the win's second success. */
const settle = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 400));
  });

function inApp(element: ReactElement) {
  return (
    <SafeAreaProvider initialMetrics={metrics}>
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <GestureHandlerRootView>
          <HapticsProvider haptics={haptics}>
            <InterfaceSoundsProvider sounds={sounds}>{element}</InterfaceSoundsProvider>
          </HapticsProvider>
        </GestureHandlerRootView>
      </EditionProvider>
    </SafeAreaProvider>
  );
}

const OPTIONS = ['ardent', 'brittle', 'candid', 'dour'] as const;
const CORRECT = 2;

/** A pick as the Core judges it. */
const judged = (right: boolean): Extract<RoundAnswer, { form: 'pick' }> => ({
  form: 'pick',
  chosen: right ? CORRECT : 0,
  correct: CORRECT,
  right,
  sheet: { answer: { text: OPTIONS[CORRECT], stressedVowels: [] }, example: undefined },
});

/** A Game with Lives at its first Round. */
const withLives: PlayingGame = {
  modeId: guessWord.id,
  presentation: guessWord.presentation ?? {},
  round: {
    number: 1,
    entryKind: 'word',
    prompt: 'open and honest',
    highlight: undefined,
    gap: undefined,
    labelKind: 'mode',
    lifeLostAfter: 200,
    form: 'pick',
    options: OPTIONS.map((text) => ({ text, stressedVowels: [] })),
    answer: undefined,
  },
  roundsPassed: 0,
  roundLimit: 15,
  lives: 5,
  livesAtStart: 5,
  played: [],
  status: 'playing',
};
const withoutLives: PlayingGame = { ...withLives, lives: undefined, livesAtStart: undefined };

/** The Game with the countdown, which an answered Game never holds, left out. */
const counted = ({ countdown: _countdown, ...game }: PlayingGame) => game;

/** The Game with its Round answered, as the Core answers it. */
function answered(game: PlayingGame, right: boolean): PlayingGame {
  return {
    ...counted(game),
    round: { ...game.round, answer: judged(right) },
    lives: right || game.lives === undefined ? game.lives : game.lives - 1,
    status: 'answered',
    answered: right
      ? { kind: 'right', xp: undefined }
      : { kind: 'wrong', answer: OPTIONS[CORRECT], lastLife: false },
    banner: false,
  };
}

const gameRound = (game: CurrentGame) =>
  inApp(
    <GameRound
      game={game}
      title="Definitions"
      label="Definition"
      onAnswer={jest.fn()}
      onNext={jest.fn()}
      onLeave={jest.fn()}
      onOpenLetter={jest.fn()}
    />,
  );

const asked: AskedRound = {
  form: 'pick',
  prompt: 'open and honest',
  highlight: undefined,
  gap: undefined,
  labelKind: 'mode',
  definition: undefined,
  options: OPTIONS.map((text) => ({ text, stressedVowels: [] })),
  nonStandardForm: undefined,
};
const entry = { kind: 'word', id: 'w_candid' } as QuickQuestionAnswer['entry'];

/** A Quick Question in a Feed whose Core judges the pick; `kept` is an answer from an earlier visit. */
function QuickQuestion({ kept }: { kept?: QuickQuestionAnswer }) {
  const [answer, setAnswer] = useState(kept);
  return (
    <QuickQuestionRound
      title="Quick question"
      round={asked}
      label="Definition"
      answer={answer}
      onAnswer={(option) => {
        setAnswer({ ...judged(option === CORRECT), entry });
      }}
    />
  );
}

/** A Word due, its right meaning the second. */
const due: DueQuestion = {
  kind: 'word',
  wordId: 'w1',
  lemma: 'meek',
  stressedVowels: [],
  meanings: ['A cloud.', 'Quiet and gentle.', 'A coin.'],
  right: 1,
};
const dueQuiz = () =>
  inApp(
    <DueQuizSheet
      visible
      questions={[due]}
      onAnswer={jest.fn()}
      onDone={jest.fn()}
      onClose={jest.fn()}
    />,
  );
const press = (label: string | RegExp) =>
  fireEvent.press(screen.getByLabelText(label), {
    nativeEvent: { timestamp: performance.now() },
  });

const poster = (end: GameEnd) =>
  inApp(
    <GameEndPoster
      game={{ ...withLives, status: end.kind === 'lives-over' ? 'lost' : 'won', end }}
      end={end}
      bestResult={undefined}
      onAgain={jest.fn()}
      onToGames={jest.fn()}
      review={false}
    />,
  );
const ended = { played: 5, right: 3, xp: 0, newBest: false };

describe('the feedback of an answer and of a Game’s end', () => {
  beforeEach(() => {
    heard = [];
    felt = [];
  });

  it('plays the sound of an answer only in the Game, and takes a Life only in a Game with Lives', async () => {
    // The Game with Lives: the sound, the answer's haptic and, after a wrong one, the Life's.
    const game = await render(gameRound(withLives));
    await game.rerender(gameRound(answered(withLives, false)));
    await settle();
    expect([heard, felt]).toEqual([['wrong'], ['warning', 'impactMedium']]);
    await game.unmount();

    // The Game without Lives: a wrong answer costs none.
    heard = [];
    felt = [];
    const endless = await render(gameRound(withoutLives));
    await endless.rerender(gameRound(answered(withoutLives, false)));
    await settle();
    expect([heard, felt]).toEqual([['wrong'], ['warning']]);
    await endless.unmount();

    heard = [];
    felt = [];
    const right = await render(gameRound(withLives));
    await right.rerender(gameRound(answered(withLives, true)));
    await settle();
    expect([heard, felt]).toEqual([['right'], ['success']]);
    await right.unmount();

    // The Quick Question: the answer's haptic alone, no sound and no Life.
    for (const [option, haptic] of [
      ['candid', 'success'],
      ['ardent', 'warning'],
    ] as const) {
      heard = [];
      felt = [];
      const question = await render(inApp(<QuickQuestion />));
      await fireEvent.press(screen.getByRole('button', { name: option }));
      await settle();
      expect([heard, felt]).toEqual([[], [haptic]]);
      await question.unmount();
    }

    // The Due Quiz: the same.
    for (const [meaning, haptic] of [
      ['B, Quiet and gentle.', 'success'],
      ['A, A cloud.', 'warning'],
    ] as const) {
      heard = [];
      felt = [];
      const quiz = await render(dueQuiz());
      await press(meaning);
      await settle();
      expect([heard, felt]).toEqual([[], [haptic]]);
      await quiz.unmount();
    }
  });

  it('plays nothing twice for a kept answer seen again', async () => {
    // A Game drawn with its Round answered, as after a remount, and drawn again.
    const kept = answered(withLives, false);
    const game = await render(gameRound(kept));
    await game.rerender(gameRound({ ...kept }));
    await settle();
    await game.unmount();

    // An answer played once, the Game drawn again and again while it shows.
    const played = await render(gameRound(withLives));
    await played.rerender(gameRound(kept));
    await played.rerender(gameRound({ ...kept }));
    await settle();
    expect([heard, felt]).toEqual([['wrong'], ['warning', 'impactMedium']]);
    await played.unmount();

    // A Quick Question drawn with the answer of an earlier visit.
    heard = [];
    felt = [];
    const question = await render(inApp(<QuickQuestion kept={{ ...judged(true), entry }} />));
    await question.rerender(inApp(<QuickQuestion kept={{ ...judged(true), entry }} />));
    await settle();
    await question.unmount();

    // A Due Quiz Word answered once: a second pick is no answer.
    const quiz = await render(dueQuiz());
    await press('A, A cloud.');
    await press(/^B, Quiet and gentle\./);
    await settle();
    expect([heard, felt]).toEqual([[], ['warning']]);
    await quiz.unmount();
  });

  it('plays the win only for a Game ended on target, once', async () => {
    const lost = await render(poster({ kind: 'lives-over', ...ended }));
    await settle();
    await lost.unmount();
    const short = await render(poster({ kind: 'finished', onTarget: false, ...ended }));
    await settle();
    await short.unmount();
    expect([heard, felt]).toEqual([[], []]);

    for (const kind of ['finished', 'time-up'] as const) {
      felt = [];
      const end: GameEnd = { kind, onTarget: true, ...ended };
      const won = await render(poster(end));
      await won.rerender(poster(end));
      await settle();
      expect([heard, felt]).toEqual([[], ['success', 'success']]);
      await won.unmount();
    }
  });
});

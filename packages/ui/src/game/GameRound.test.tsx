import {
  anagramMode,
  anglicismMode,
  byLettersMode,
  correctionMode,
  guessWord,
  originMode,
  pairsMode,
  stressMode,
  survivalMode,
  timedMode,
  typeWordMode,
  type GameMode,
  type PlayingGame,
} from '@slovo/core/testing';
import type { Tip } from '@slovo/contracts';
import type {
  GivenAnswer,
  Haptics,
  PlayedRound,
  QuickQuestionAnswer,
  QuickQuestionRound as AskedRound,
  RoundAnswer,
  RoundBlank,
} from '@slovo/core';
import {
  coreTokens,
  EditionProvider,
  FeedPage,
  fill,
  GameRound,
  HapticsProvider,
  InterfaceSoundsProvider,
  QuickQuestionRound,
  TokensProvider,
  typeStyle,
  type ColorScheme,
  type DesignTokens,
} from '@slovo/ui';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  act,
  fireEvent,
  render,
  screen,
  userEvent,
  waitFor,
  within,
} from '@testing-library/react-native';
import { useState } from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  Dimensions,
  Platform,
  processColor,
  ScrollView,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { testStrings } from '../test-strings';
import {
  answerPanelFill,
  entryCardFrame,
  roundBanner,
  roundShort,
  space,
  swipeStampLayout,
} from '../tokens';

/** What a Game takes from the registered Game Mode it is played in. */
const inMode = ({ id, presentation = {} }: GameMode) => ({ modeId: id, presentation });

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
      pairsHint: 'Match each word to its meaning',
      stressHint: 'Tap the stressed vowel',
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
      typed: { label: 'Your answer', submit: 'Check' },
      timer: { one: '{count} second left', other: '{count} seconds left' },
      timerShown: '{seconds} s',
      timeLost: '−{seconds} s',
      timeLostLabel: { one: 'minus {count} second', other: 'minus {count} seconds' },
      countdown: 'Starts in {seconds}',
      prompts: {
        meaning: '“{word}” means…',
        instead: 'instead of “{wrong}”',
      },
    },
    openLetter: 'Open a letter',
    letters: {
      label: '{letter}, {place} letter',
      empty: '{place} letter, empty',
      ordinals: ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'],
    },
    exit: {
      label: 'Leave the Game',
      title: 'Leave?',
      message: 'The Game ends.',
      confirm: 'Leave',
      cancel: 'Play on',
    },
  },
  wordCard: {
    stress: 'stress on {vowels}',
    stressOr: 'or',
    example: '{text}',
    exampleAuthor: '{author}',
  },
});

/** A screen with no insets, so the sheet needn't wait for the device's. */
const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

/** The haptics of a right and a wrong answer. */
const success = jest.fn();
const warning = jest.fn();
/** The haptic of a lost Life. */
const impactMedium = jest.fn();

const haptics: Haptics = {
  selection: jest.fn(),
  impactLight: jest.fn(),
  impactMedium,
  success,
  warning,
};

const OPTIONS = ['ardent', 'brittle', 'candid', 'dour'] as const;
/** The place of the right option. */
const CORRECT = 2;

const first: PlayingGame = {
  ...inMode(guessWord),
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

/** The Game with its Round answered as given, as the Game in play answers it. */
/** What the answered state tells the banner; no Round here shows the right answer's text. */
function answeredAs(right: boolean): Extract<PlayingGame, { status: 'answered' }>['answered'] {
  return right ? { kind: 'right', xp: undefined } : { kind: 'wrong', answer: '', lastLife: false };
}

function answered(game: PlayingGame, given: GivenAnswer): PlayingGame {
  if (given.form === 'vowel') return answeredVowel(game, given.position);
  if (given.form === 'pairs') return answeredPair(game, given.word, given.definition);
  if (given.form === 'typed') return answeredTyped(game, given.text);
  if (given.form === 'chips') return answeredChips(game, given.chips);
  return answeredPick(game, given);
}

/** The Game with the countdown, which an answered Game never holds, left out. */
const counted = ({ countdown: _countdown, ...game }: PlayingGame) => game;

/** The Game with its pick Round answered with the option at that place. */
function answeredPick(game: PlayingGame, given: GivenAnswer): PlayingGame {
  const chosen = given.form === 'pick' ? given.option : -1;
  return {
    ...counted(game),
    round: {
      ...game.round,
      answer: {
        form: 'pick',
        chosen,
        correct: CORRECT,
        right: chosen === CORRECT,
        sheet: { answer: { text: OPTIONS[CORRECT], stressedVowels: [] }, example: undefined },
      },
    },
    lives: chosen === CORRECT || game.lives === undefined ? game.lives : game.lives - 1,
    status: 'answered',
    answered: answeredAs(chosen === CORRECT),
    banner: false,
  };
}

/** A Round of «Наголос» about a Word, «banana» with its second vowel stressed, its sheet the Word's Example. */
const wordVowelRound: PlayingGame = {
  ...first,
  ...inMode(stressMode),
  round: {
    number: 1,
    entryKind: 'word',
    prompt: 'banana',
    highlight: undefined,
    gap: undefined,
    labelKind: 'mode',
    lifeLostAfter: 200,
    form: 'vowel',
    vowels: [1, 3, 5],
    answer: undefined,
  },
};

/** A Round of «Наголос» about a stress trap, «mango» stressed on its first vowel, its sheet the explanation. */
const trapVowelRound: PlayingGame = {
  ...first,
  ...inMode(stressMode),
  round: {
    number: 1,
    entryKind: 'correction',
    prompt: 'mango',
    highlight: undefined,
    gap: undefined,
    labelKind: 'mode',
    lifeLostAfter: 200,
    form: 'vowel',
    vowels: [1, 4],
    answer: undefined,
  },
};

/** What the Core holds back of each vowel Round until it is answered: its stressed vowels and its sheet, by prompt. */
const VOWEL_ANSWERS: Record<string, Pick<VowelAnswer, 'stressed' | 'sheet'>> = {
  banana: {
    stressed: [3],
    sheet: {
      answer: { text: 'bana\u0301na', stressedVowels: ['a'] },
      example: { text: 'A banana a day.', author: 'A. Grocer' },
    },
  },
  mango: {
    stressed: [1],
    sheet: {
      answer: { text: 'ma\u0301ngo', stressedVowels: ['a'] },
      example: undefined,
      explanation: 'Say MAngo, not manGO.',
    },
  },
};

type VowelAnswer = Extract<RoundAnswer, { form: 'vowel' }>;

/** The Game with its vowel Round answered with the vowel at that position. */
function answeredVowel(game: PlayingGame, chosen: number): PlayingGame {
  const { round } = game;
  const held = VOWEL_ANSWERS[round.prompt];
  if (held === undefined) throw new Error(`No vowel Round is «${round.prompt}»`);
  const right = held.stressed.includes(chosen);
  return {
    ...counted(game),
    round: { ...round, answer: { form: 'vowel', chosen, right, ...held } },
    lives: right || game.lives === undefined ? game.lives : game.lives - 1,
    status: 'answered',
    answered: answeredAs(right),
    banner: false,
  };
}

/** The first Round asking about a Synonym Row, the dominant its prompt, as the Core builds it. */
const rowRound: PlayingGame = {
  ...first,
  round: { ...first.round, entryKind: 'synonymRow', labelKind: 'synonymRow', prompt: 'frank' },
};

/** The first Round asking a Tip its own question, a long one, as the Core builds it. */
const tipRound: PlayingGame = {
  ...first,
  round: {
    ...first.round,
    entryKind: 'tip',
    labelKind: 'tip',
    prompt:
      'Which of these words would you choose to describe a friend who always says what they think?',
  },
};

/** The sixth Round of «Вгадай слово», an Example with a gap where its Word stands, as the Core builds it. */
const gapRound: PlayingGame = {
  ...first,
  round: {
    ...first.round,
    number: 6,
    prompt: 'She gave a … account of the evening.',
    highlight: { start: 11, end: 12 },
    gap: { start: 11, end: 12 },
    labelKind: 'gap',
  },
};

/** A Round of «Знайди помилку»: a sentence with its non-standard form highlighted, no gap. */
const highlightRound: PlayingGame = {
  ...first,
  round: {
    ...first.round,
    entryKind: 'correction',
    prompt: 'She took measures quickly.',
    highlight: { start: 4, end: 17 },
  },
};

/** A pairs grid of «Пари»: its Words, and the place of each one's Definition among the Definitions. */
const PAIR_WORDS = ['ardent', 'candid'] as const;
const PAIR_DEFINITIONS = ['open and honest', 'full of passion'] as const;
const OWN_DEFINITION = [1, 0] as const;

const pairsRound: PlayingGame = {
  ...first,
  ...inMode(pairsMode),
  round: {
    number: 1,
    entryKind: 'word',
    prompt: '',
    highlight: undefined,
    gap: undefined,
    labelKind: 'mode',
    lifeLostAfter: 200,
    form: 'pairs',
    words: PAIR_WORDS.map((text) => ({ shown: { text, stressedVowels: [] }, state: 'open' })),
    definitions: PAIR_DEFINITIONS.map((shown) => ({ shown, state: 'open' })),
    answer: undefined,
  },
};

/** The Game with its pairs Round answered with the Word, then the Definition at those places. */
function answeredPair(game: PlayingGame, word: number, definition: number): PlayingGame {
  const correct = OWN_DEFINITION[word] ?? -1;
  const right = definition === correct;
  return {
    ...counted(game),
    round: {
      ...game.round,
      answer: {
        form: 'pairs',
        word,
        definition,
        correct,
        right,
        sheet: {
          answer: { text: PAIR_WORDS[word] ?? '', stressedVowels: [] },
          example: { text: 'An ardent reader.', author: undefined },
        },
      },
    },
    lives: right || game.lives === undefined ? game.lives : game.lives - 1,
    status: 'answered',
    answered: answeredAs(right),
    banner: false,
  };
}

/** A Round of «За літерами»: «well-read» to type, its hyphen in place from the start. */
const TYPED = 'well-read';
const typedRound: PlayingGame = {
  ...first,
  ...inMode(byLettersMode),
  round: {
    number: 1,
    entryKind: 'word',
    prompt: 'having read much',
    highlight: undefined,
    gap: undefined,
    labelKind: 'mode',
    lifeLostAfter: 200,
    form: 'typed',
    blanks: Array.from(TYPED, (character): RoundBlank => (character === '-' ? { mark: '-' } : {})),
    canOpenLetter: true,
    answer: undefined,
  },
};

/** The Game with its typed Round answered with the text, right only as typed exactly. */
function answeredTyped(game: PlayingGame, typed: string): PlayingGame {
  const right = typed === TYPED;
  return {
    ...counted(game),
    round: {
      ...game.round,
      answer: {
        form: 'typed',
        typed,
        expected: TYPED,
        right,
        sheet: {
          answer: { text: TYPED, stressedVowels: [] },
          example: { text: 'A well-read friend.', author: undefined },
        },
      },
    },
    lives: right || game.lives === undefined ? game.lives : game.lives - 1,
    status: 'answered',
    answered: answeredAs(right),
    banner: false,
  };
}

/** The Game with the first blank of its typed Round opened, as the Game in play opens it. */
function withLetterOpened(game: PlayingGame): PlayingGame {
  const { round } = game;
  if (round.form !== 'typed' || round.blanks === undefined) return game;
  const empty = (blank: RoundBlank) => !('mark' in blank) && blank.letter === undefined;
  const first = round.blanks.findIndex(empty);
  const blanks = round.blanks.map((blank, place) =>
    place === first ? { letter: TYPED[place] ?? '' } : blank,
  );
  const left = blanks.filter(empty).length;
  return { ...game, round: { ...round, blanks, canOpenLetter: left > 1 } };
}

/** A Round of «Анаграми»: «o'brok» from shuffled letters, its apostrophe in place. */
const CHIPS = ['k', 'o', 'r', 'b', 'o'] as const;
const ANAGRAM = ['o', 'b', 'r', 'o', 'k'] as const;
const chipsRound: PlayingGame = {
  ...first,
  ...inMode(anagramMode),
  round: {
    number: 1,
    entryKind: 'word',
    prompt: 'a tribute paid in kind',
    highlight: undefined,
    gap: undefined,
    labelKind: 'mode',
    lifeLostAfter: 200,
    form: 'chips',
    chipKind: 'letter',
    chips: CHIPS,
    fixed: [{ at: 1, text: "'" }],
    answer: undefined,
  },
};

/** The Game with its chips Round answered with the chips at those places, equal chips interchangeable. */
function answeredChips(game: PlayingGame, chosen: readonly number[]): PlayingGame {
  const right = chosen.every((place, index) => CHIPS[place] === ANAGRAM[index]);
  return {
    ...counted(game),
    round: {
      ...game.round,
      answer: {
        form: 'chips',
        chosen,
        expected: ANAGRAM,
        right,
        sheet: {
          answer: { text: "o'brok", stressedVowels: [] },
          example: { text: 'An o’brok of grain.', author: undefined },
        },
      },
    },
    lives: right || game.lives === undefined ? game.lives : game.lives - 1,
    status: 'answered',
    answered: answeredAs(right),
    banner: false,
  };
}

/** The mode's label over a Round, by its answer form. */
const LABELS: Partial<Record<PlayingGame['round']['form'], string>> = {
  vowel: 'Where is the stress?',
  pairs: 'Find the pairs',
};

function Game({
  start,
  onAnswer,
  onLeave,
  onOpenLetter,
}: {
  start: PlayingGame;
  onAnswer: (given: GivenAnswer) => void;
  onLeave: () => void;
  onOpenLetter: () => void;
}) {
  const [game, setGame] = useState(start);
  return (
    <GameRound
      game={game}
      title="Definitions"
      label={LABELS[game.round.form] ?? 'Definition'}
      onAnswer={(given) => {
        onAnswer(given);
        setGame((shown) => answered(shown, given));
      }}
      onNext={jest.fn()}
      onLeave={onLeave}
      onOpenLetter={() => {
        onOpenLetter();
        setGame(withLetterOpened);
      }}
    />
  );
}

/** The Interface sounds the Round asks for. */
const play = jest.fn();

async function renderRound(
  onAnswer: (given: GivenAnswer) => void = jest.fn(),
  onLeave: () => void = jest.fn(),
  start: PlayingGame = first,
  onOpenLetter: () => void = jest.fn(),
) {
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <HapticsProvider haptics={haptics}>
          <InterfaceSoundsProvider sounds={{ play }}>
            <Game start={start} onAnswer={onAnswer} onLeave={onLeave} onOpenLetter={onOpenLetter} />
          </InterfaceSoundsProvider>
        </HapticsProvider>
      </EditionProvider>
    </SafeAreaProvider>,
  );
}

/** How long a new Round's options take no tap, as they rise in, in milliseconds. */
const ROUND_HOLD = 400;

/** How long the answer banner takes no tap, as it slides in, in milliseconds. */
const BANNER_HOLD = 350;

/** Reads `performance.now` from a clock of the test's own; the call returned moves it on. */
function clock(): (ms: number) => void {
  let now = 1_000;
  jest.spyOn(performance, 'now').mockImplementation(() => now);
  return (ms) => {
    now += ms;
  };
}

/** An element on the screen, as the queries return it. */
type Shown = ReturnType<typeof screen.getByTestId>;

describe('GameRound', () => {
  it('counts the Rounds passed out of the Round limit and the Lives out of those the Game started with', async () => {
    await renderRound(jest.fn(), jest.fn(), { ...first, roundsPassed: 7, lives: 4 });

    expect(screen.getByTestId('game-progress').props['accessibilityLabel']).toBe(
      'Rounds passed: 7 of 15',
    );
    expect(screen.getByTestId('game-lives')).toHaveAccessibleName('Lives: 4 of 5');
  });

  it('shows the Lives as flags alone, with no line of text to repeat them', async () => {
    await renderRound(jest.fn(), jest.fn(), { ...first, lives: 4 });

    expect(screen.getByTestId('game-lives')).toHaveAccessibleName('Lives: 4 of 5');
    expect(screen.queryByText(/Lives:/)).toBeNull();
  });

  it('heads the Round with the mode’s title and the Round in play out of the Round limit', async () => {
    await renderRound(jest.fn(), jest.fn(), {
      ...first,
      round: { ...first.round, number: 3 },
      roundsPassed: 2,
    });

    expect(screen.getByRole('header', { name: 'Definitions · 3/15' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Leave the Game' })).toBeOnTheScreen();
  });

  it('fills a segment per Round passed out of the Round limit, a miss in its own colour, then the current one, then the rest', async () => {
    const played = (number: number, right: boolean): PlayedRound => {
      const { round } = answeredPick(first, { form: 'pick', option: right ? CORRECT : 0 });
      if (round.answer === undefined) throw new Error('No answer');
      const entry = { kind: 'word', id: 'w_candid' } as PlayedRound['entry'];
      return { ...round, number, answer: round.answer, entry, right };
    };
    const colors = { ...coreTokens.colors.light, accent: '#FF3B2F', wrong: '#140C0A' };
    await render(
      <TokensProvider
        tokens={{ ...coreTokens, colors: { ...coreTokens.colors, light: colors } }}
        colorScheme="light"
      >
        <SafeAreaProvider initialMetrics={metrics}>
          <EditionProvider edition={{ locale: 'en' }} strings={strings}>
            <HapticsProvider haptics={haptics}>
              <InterfaceSoundsProvider sounds={{ play }}>
                <Game
                  start={{
                    ...first,
                    round: { ...first.round, number: 7 },
                    roundsPassed: 6,
                    played: [
                      played(1, true),
                      played(2, false),
                      played(3, true),
                      played(4, true),
                      played(5, true),
                      played(6, true),
                    ],
                  }}
                  onAnswer={jest.fn()}
                  onLeave={jest.fn()}
                  onOpenLetter={jest.fn()}
                />
              </InterfaceSoundsProvider>
            </HapticsProvider>
          </EditionProvider>
        </SafeAreaProvider>
      </TokensProvider>,
    );
    const fillOf = (place: number): unknown => {
      const style: unknown = screen.getByTestId(`game-progress-${String(place)}`).props['style'];
      return (StyleSheet.flatten(style as ViewStyle) as ViewStyle | undefined)?.backgroundColor;
    };

    expect(screen.getAllByTestId(/^game-progress-\d+$/)).toHaveLength(15);
    // 6 of 15 Rounds passed fill 6 segments, the 2nd the miss; the 7th is the current one.
    expect([0, 1, 2, 3, 4, 5].map(fillOf)).toEqual([
      colors.accent,
      colors.wrong,
      colors.accent,
      colors.accent,
      colors.accent,
      colors.accent,
    ]);
    expect(fillOf(6)).toBe(colors.muted);
    expect(fillOf(7)).toBe(colors.silhouette);
    expect(fillOf(14)).toBe(colors.silhouette);
  });

  it('counts the Rounds passed with no limit in a mode without one, and its own Lives', async () => {
    await renderRound(jest.fn(), jest.fn(), {
      ...first,
      ...inMode(survivalMode),
      roundsPassed: 23,
      roundLimit: undefined,
      lives: 2,
      livesAtStart: 3,
    });

    expect(screen.getByTestId('game-progress').props['accessibilityLabel']).toBe(
      'Rounds passed: 23',
    );
    expect(screen.getByText('Passed: 23')).toBeTruthy();
    expect(screen.queryByTestId('game-progress-bar')).toBeNull();
    expect(screen.getByRole('header', { name: 'Definitions' })).toBeOnTheScreen();
    expect(screen.getByTestId('game-lives')).toHaveAccessibleName('Lives: 2 of 3');
  });

  it.each([
    ['all Words', ['candid', 'ardent', 'brittle', 'dour'], 'roundOptionWord'],
    // The Stress mark is no letter of its own: a 14-letter Word keeps the large word tier.
    [
      'a stressed Word of 14 letters among Words',
      ['candid', 'circumspe\u0301ction', 'brittle', 'dour'],
      'roundOptionWord',
    ],
    [
      'a sentence among Words',
      ['candid', 'open and honest', 'brittle', 'dour'],
      'roundOptionSentence',
    ],
    [
      'a long text among them',
      [
        'candid',
        'open and honest',
        'speaking openly and honestly about what one thinks, even when it is unwelcome',
        'dour',
      ],
      'roundOptionLong',
    ],
  ] as const)(
    'sizes the options of one Round alike, for their longest text: %s',
    async (_, texts, role) => {
      const { round } = first;
      if (round.form !== 'pick') throw new Error('The first Round is a pick Round');
      await renderRound(jest.fn(), jest.fn(), {
        ...first,
        round: { ...round, options: texts.map((text) => ({ text, stressedVowels: [] })) },
      });

      const { fontSize, fontFamily, fontWeight } = typeStyle(role, coreTokens);
      texts.forEach((text, place) => {
        expect(
          within(screen.getByTestId(`game-option-${String(place)}`)).getByText(text),
        ).toHaveStyle({ fontSize, fontFamily, fontWeight });
      });
    },
  );

  it.each([
    [
      'a short sentence with one-word options',
      'He was the chair.',
      ['was', 'seemed', 'got', 'sat'],
    ],
    [
      'a long sentence with longer options',
      'The new rules take effect from the first day of the month.',
      ['come into force', 'get stricter', 'go away', 'stay the same'],
    ],
  ] as const)(
    'sets every Round of a Correction mode in the text face, its question and its options: %s',
    async (_, prompt, texts) => {
      const { round } = highlightRound;
      if (round.form !== 'pick') throw new Error('The highlighted Round is a pick Round');
      await renderRound(jest.fn(), jest.fn(), {
        ...highlightRound,
        ...inMode(correctionMode),
        round: {
          ...round,
          prompt,
          highlight: { start: 0, end: 2 },
          options: texts.map((text) => ({ text, stressedVowels: [] })),
        },
      });

      const question = typeStyle('roundPrompt', coreTokens);
      expect(
        within(screen.getByTestId('game-prompt')).getByText(prompt.slice(2), { exact: false }),
      ).toHaveStyle({
        fontFamily: question.fontFamily,
        fontWeight: question.fontWeight,
      });
      const option = typeStyle('roundOptionSentence', coreTokens);
      texts.forEach((text, place) => {
        expect(
          within(screen.getByTestId(`game-option-${String(place)}`)).getByText(text),
        ).toHaveStyle({ fontFamily: option.fontFamily, fontWeight: option.fontWeight });
      });
    },
  );

  it('shows a right answer as right', async () => {
    await renderRound();

    await fireEvent.press(screen.getByRole('button', { name: 'candid' }));

    expect(screen.getByRole('button', { name: 'candid, Right' })).toBeTruthy();
    expect(screen.queryByText('Your choice')).toBeNull();
    expect(screen.getByRole('header', { name: 'Spot on!' })).toBeTruthy();
  });

  it('asks for the right sound for a right answer and the wrong sound for a wrong one', async () => {
    play.mockClear();
    await renderRound();
    await fireEvent.press(screen.getByRole('button', { name: 'candid' }));
    expect(play.mock.calls).toEqual([['right']]);

    play.mockClear();
    await renderRound();
    await fireEvent.press(screen.getByRole('button', { name: 'brittle' }));
    expect(play.mock.calls).toEqual([['wrong']]);
  });

  it('shows a wrong choice beside the right answer', async () => {
    await renderRound();

    await fireEvent.press(screen.getByRole('button', { name: 'brittle' }));

    expect(screen.getByRole('button', { name: 'brittle, Your choice' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'candid, Right' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Close. Next one will land.' })).toBeTruthy();
  });

  it('leaves every option of an answered Round available to VoiceOver, the right and the chosen named', async () => {
    await renderRound();

    await fireEvent.press(screen.getByRole('button', { name: 'brittle' }));

    const options = screen.getAllByTestId(/^game-option-\d+$/);
    expect(options.length).toBeGreaterThan(2);
    for (const option of options) expect(option).toBeEnabled();
    expect(screen.getByRole('button', { name: 'brittle, Your choice' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'candid, Right' })).toBeEnabled();
  });

  it('takes one answer a Round: a second tap does not count', async () => {
    const onAnswer = jest.fn();
    await renderRound(onAnswer);

    await fireEvent.press(screen.getByRole('button', { name: 'brittle' }));
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'dour' }));
    await user.press(screen.getByRole('button', { name: 'brittle, Your choice' }));

    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith({ form: 'pick', option: 1 });
    expect(screen.getByRole('button', { name: 'brittle, Your choice' })).toBeTruthy();
  });

  it("asks a Synonym Row's question under its own label, and takes an answer", async () => {
    const onAnswer = jest.fn();
    await renderRound(onAnswer, jest.fn(), rowRound);

    expect(screen.getByTestId('game-prompt')).toHaveAccessibleName(
      'Synonyms. What is a synonym of “frank”?',
    );
    expect(screen.getByText('What is a synonym of “frank”?')).toBeOnTheScreen();
    expect(screen.queryByText('Definition')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'candid' }));

    expect(onAnswer).toHaveBeenCalledWith({ form: 'pick', option: CORRECT });
    expect(screen.getByRole('button', { name: 'candid, Right' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Spot on!' })).toBeTruthy();
  });

  it('names a highlight that is no gap after the prompt, under the mode’s label', async () => {
    await renderRound(jest.fn(), jest.fn(), highlightRound);

    expect(screen.getByTestId('game-prompt')).toHaveAccessibleName(
      'Definition. She took measures quickly. Marked: took measures',
    );
  });

  it('names the wrong form a type-word Round asks to replace over its sentence', async () => {
    await renderRound(jest.fn(), jest.fn(), {
      ...typedRound,
      ...inMode(typeWordMode),
      round: {
        ...typedRound.round,
        prompt: 'It is probly true.',
        highlight: { start: 6, end: 12 },
      },
    });

    expect(screen.getByTestId('game-instead')).toHaveTextContent('instead of “probly”');
    // The board heads the wrong form in ink and shows nothing of the sentence (g3).
    expect(screen.getByTestId('game-prompt')).toHaveAccessibleName(
      'Definition. instead of “probly”',
    );
  });

  it('asks a type-word Round under its label in the ask role, the form muted under it', async () => {
    const { ink, muted } = coreTokens.colors.light;
    await renderRound(jest.fn(), jest.fn(), {
      ...typedRound,
      ...inMode(typeWordMode),
      round: {
        ...typedRound.round,
        prompt: 'It is probly true.',
        highlight: { start: 6, end: 12 },
      },
    });

    const ask = typeStyle('roundAsk', coreTokens);
    expect(screen.getByTestId('game-ask')).toHaveTextContent('Definition');
    expect(screen.getByTestId('game-ask')).toHaveStyle({
      fontSize: ask.fontSize,
      fontWeight: ask.fontWeight,
      color: ink,
    });
    expect(screen.getByTestId('game-instead')).toHaveStyle({
      fontSize: typeStyle('roundInstead', coreTokens).fontSize,
      color: muted,
    });
  });

  it('shows no ask over the card of a Round of another mode', async () => {
    await renderRound(jest.fn(), jest.fn(), typedRound);

    expect(screen.queryByTestId('game-ask')).not.toBeOnTheScreen();
  });

  it('shows the anglicism’s sentence alone under the mode’s label, the anglicism marked', async () => {
    await renderRound(jest.fn(), jest.fn(), { ...highlightRound, ...inMode(anglicismMode) });

    expect(screen.getByTestId('game-prompt')).toHaveAccessibleName(
      'Definition. She took measures quickly. Marked: took measures',
    );
    expect(screen.queryByTestId('game-instead')).not.toBeOnTheScreen();
  });

  it('shows the Word of an origin Round on its tile, read whole on the card', async () => {
    await renderRound(jest.fn(), jest.fn(), {
      ...first,
      ...inMode(originMode),
      round: { ...first.round, prompt: 'candid' },
    });

    expect(screen.getByTestId('game-word')).toHaveTextContent('candid');
    expect(screen.getByTestId('game-prompt')).toHaveAccessibleName('Definition. candid');
  });

  it('keeps the Word of an origin Round on one line, shrunk to it rather than broken inside', async () => {
    await renderRound(jest.fn(), jest.fn(), {
      ...first,
      ...inMode(originMode),
      round: { ...first.round, prompt: 'candid' },
    });

    const word = within(screen.getByTestId('game-word')).getByText('andid', { exact: false });
    expect(word).toHaveProp('numberOfLines', 1);
    expect(word).toHaveProp('adjustsFontSizeToFit', true);
  });

  it('gives a mode an Edition adds the looks it declares, as a Core mode gets them', async () => {
    const editionMode: GameMode = {
      ...originMode,
      id: 'edition-origin',
      presentation: { head: 'ink', card: 'word' },
    };
    await renderRound(jest.fn(), jest.fn(), {
      ...first,
      ...inMode(editionMode),
      round: { ...first.round, prompt: 'candid' },
    });

    expect(screen.getByTestId('game-word')).toHaveTextContent('candid');
    // Headed in ink: the label is the question's own heading, not the red label on the ground.
    expect(screen.getByTestId('game-ask')).toHaveTextContent('Definition');
  });

  it('keeps the plain prompt in any other mode', async () => {
    await renderRound(jest.fn(), jest.fn(), highlightRound);

    expect(screen.queryByTestId('game-word')).not.toBeOnTheScreen();
    expect(screen.queryByTestId('game-instead')).not.toBeOnTheScreen();
  });

  it('asks a Tip its own question, whole however long, under its own label, and takes an answer', async () => {
    const onAnswer = jest.fn();
    await renderRound(onAnswer, jest.fn(), tipRound);

    expect(screen.getByTestId('game-prompt')).toHaveAccessibleName(`Tip. ${tipRound.round.prompt}`);
    expect(screen.getByText(tipRound.round.prompt)).toBeOnTheScreen();
    expect(screen.queryByText('Definition')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'dour' }));

    expect(onAnswer).toHaveBeenCalledWith({ form: 'pick', option: 3 });
    expect(screen.getByRole('button', { name: 'dour, Your choice' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'candid, Right' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Close. Next one will land.' })).toBeTruthy();
  });

  it('asks a Word by its Example with a gap under its own label, VoiceOver reading the gap, and takes an answer', async () => {
    const onAnswer = jest.fn();
    await renderRound(onAnswer, jest.fn(), gapRound);

    expect(screen.getByTestId('game-prompt')).toHaveAccessibleName(
      'Which word is missing? She gave a gap account of the evening.',
    );
    expect(screen.getByText('She gave a … account of the evening.')).toBeOnTheScreen();
    expect(screen.queryByText('Definition')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'candid' }));

    expect(onAnswer).toHaveBeenCalledWith({ form: 'pick', option: CORRECT });
    expect(screen.getByRole('button', { name: 'candid, Right' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Spot on!' })).toBeTruthy();
  });

  it('shows a Word with its Definition under it, VoiceOver reading both, and takes an answer', async () => {
    const onAnswer = jest.fn();
    await renderRound(onAnswer, jest.fn(), {
      ...first,
      ...inMode(originMode),
      round: { ...first.round, prompt: 'candour', definition: 'Open honesty.' },
    });

    // «Звідки слово» heads its Word in ink on its tile and shows nothing besides (g4).
    expect(screen.getByTestId('game-prompt')).toHaveAccessibleName('Definition. candour');
    expect(screen.getByText('candour')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'candid' }));

    expect(onAnswer).toHaveBeenCalledWith({ form: 'pick', option: CORRECT });
    expect(screen.getByRole('header', { name: 'Spot on!' })).toBeTruthy();
  });

  it('shows no Definition for a Round without one', async () => {
    await renderRound();

    expect(screen.queryByTestId('game-definition')).toBeNull();
  });

  describe('a vowel Round', () => {
    it('asks under the mode’s label with the Word’s vowels as buttons VoiceOver reads by place', async () => {
      await renderRound(jest.fn(), jest.fn(), wordVowelRound);

      expect(screen.getByRole('header', { name: 'Where is the stress?' })).toHaveTextContent(
        'Where is the stress?',
      );
      expect(screen.getByTestId('game-vowels')).toHaveTextContent('banana', { exact: true });
      expect(
        screen.getAllByRole('button').map((button): unknown => button.props['accessibilityLabel']),
      ).toEqual(['Leave the Game', 'a, second letter', 'a, fourth letter', 'a, sixth letter']);
    });

    it('answers a Word with the vowel tapped and says it is right', async () => {
      const onAnswer = jest.fn();
      await renderRound(onAnswer, jest.fn(), wordVowelRound);

      await fireEvent.press(screen.getByRole('button', { name: 'a, fourth letter' }));

      expect(onAnswer).toHaveBeenCalledWith({ form: 'vowel', position: 3 });
      expect(screen.getByRole('button', { name: 'a, fourth letter, Right' })).toBeTruthy();
      expect(screen.getByRole('header', { name: 'Spot on!' })).toBeTruthy();
    });

    it('shows a stress trap’s wrong tap beside its Stress, and the explanation on the answer card', async () => {
      const onAnswer = jest.fn();
      await renderRound(onAnswer, jest.fn(), trapVowelRound);

      await fireEvent.press(screen.getByRole('button', { name: 'o, fifth letter' }));
      await userEvent
        .setup()
        .press(screen.getByRole('button', { name: 'a, second letter, Right' }));

      expect(onAnswer).toHaveBeenCalledTimes(1);
      expect(onAnswer).toHaveBeenCalledWith({ form: 'vowel', position: 4 });
      expect(screen.getByRole('button', { name: 'o, fifth letter, Your choice' })).toBeTruthy();
      expect(screen.getByRole('header', { name: 'Close. Next one will land.' })).toBeTruthy();
      expect(screen.getByTestId('game-answer-card-line')).toHaveTextContent(
        'Say MAngo, not manGO.',
      );
    });
  });

  describe('a pairs Round', () => {
    it('asks under the Edition’s pairs line with the grid’s Words and Definitions as buttons', async () => {
      await renderRound(jest.fn(), jest.fn(), pairsRound);

      expect(screen.getByRole('header', { name: 'Match each word to its meaning' })).toBeTruthy();
      expect(
        screen.getAllByRole('button').map((button): unknown => button.props['accessibilityLabel']),
      ).toEqual(['Leave the Game', 'ardent', 'candid', 'open and honest', 'full of passion']);
    });

    it('answers with the Word, then the Definition tapped, and says it is right', async () => {
      const onAnswer = jest.fn();
      await renderRound(onAnswer, jest.fn(), pairsRound);

      await fireEvent.press(screen.getByRole('button', { name: 'candid' }));
      await fireEvent.press(screen.getByRole('button', { name: 'open and honest' }));

      expect(onAnswer).toHaveBeenCalledWith({ form: 'pairs', word: 1, definition: 0 });
      expect(screen.getByRole('header', { name: 'Spot on!' })).toBeTruthy();
      expect(screen.getByTestId('game-lives')).toHaveAccessibleName('Lives: 5 of 5');
    });

    it('rises over the answer panel, so no pair stays under it', async () => {
      await renderRound(jest.fn(), jest.fn(), answeredPair(pairsRound, 1, 1));
      const at = (y: number, height: number) => ({
        nativeEvent: { layout: { x: 0, y, width: 375, height } },
      });
      const scroll = screen.getByTestId('game-round-scroll');
      await fireEvent(scroll, 'layout', at(0, 560));
      await fireEvent(screen.getByTestId('game-question-top'), 'layout', at(150, 0));
      await fireEvent(screen.getByTestId('game-sheet'), 'layout', at(0, 207));
      const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
      await fireEvent(scroll, 'contentSizeChange', 375, 640);

      // To the content's foot, which keeps the panel's room.
      expect(scrollTo).toHaveBeenLastCalledWith({ y: 80, animated: true });
      scrollTo.mockRestore();
    });

    it('takes a Life for a wrong pair', async () => {
      await renderRound(jest.fn(), jest.fn(), pairsRound);

      await fireEvent.press(screen.getByRole('button', { name: 'ardent' }));
      await fireEvent.press(screen.getByRole('button', { name: 'open and honest' }));

      expect(screen.getByRole('header', { name: 'Close. Next one will land.' })).toBeTruthy();
      expect(screen.getByTestId('game-lives')).toHaveAccessibleName('Lives: 4 of 5');
    });
  });

  describe('a chips Round', () => {
    it('asks a Definition under the mode’s label, with the letters as chips and the apostrophe in place', async () => {
      await renderRound(jest.fn(), jest.fn(), chipsRound);

      expect(screen.getByTestId('game-prompt').props['accessibilityLabel']).toBe(
        'Definition. a tribute paid in kind',
      );
      expect(screen.queryAllByTestId(/^chips-\d+$/)).toHaveLength(5);
      expect(screen.getByRole('button', { name: 'k' })).toBeEnabled();
    });

    it('answers with the chips in the order tapped and says it is right', async () => {
      const onAnswer = jest.fn();
      await renderRound(onAnswer, jest.fn(), chipsRound);

      for (const place of [1, 3, 2, 4, 0]) {
        await fireEvent.press(screen.getByTestId(`chips-${String(place)}`));
      }

      expect(onAnswer).toHaveBeenCalledWith({ form: 'chips', chips: [1, 3, 2, 4, 0] });
      expect(screen.getByTestId('chips-line')).toHaveTextContent("o'brok");
      expect(screen.getByRole('header', { name: 'Spot on!' })).toBeTruthy();
    });

    it('takes a Life for a Word assembled wrong and says it is wrong', async () => {
      await renderRound(jest.fn(), jest.fn(), chipsRound);

      for (const place of [0, 1, 2, 3, 4]) {
        await fireEvent.press(screen.getByTestId(`chips-${String(place)}`));
      }

      expect(screen.getByRole('header', { name: 'Close. Next one will land.' })).toBeTruthy();
      expect(screen.getByTestId('game-lives')).toHaveAccessibleName('Lives: 4 of 5');
    });
  });

  describe('a typed Round with blanks', () => {
    it('asks under the mode’s label with a blank per letter VoiceOver reads by place, the hyphen in place', async () => {
      await renderRound(jest.fn(), jest.fn(), typedRound);

      expect(screen.getByTestId('game-prompt').props['accessibilityLabel']).toBe(
        'Definition. having read much',
      );
      // Eight letters, the fifth the «r» after the hyphen, which stands in its place.
      expect(screen.getAllByLabelText(/ letter, empty$/)).toHaveLength(8);
      expect(screen.getByLabelText('fifth letter, empty')).toBeOnTheScreen();
      expect(screen.getByTestId('game-typed-blanks')).toHaveTextContent('-', { exact: false });
      expect(screen.getByLabelText('Your answer')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Open a letter' })).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Check' })).toBeDisabled();
    });

    it('opens the first blank’s letter at «Open a letter», at no cost', async () => {
      const onOpenLetter = jest.fn();
      await renderRound(jest.fn(), jest.fn(), typedRound, onOpenLetter);

      await fireEvent.press(screen.getByRole('button', { name: 'Open a letter' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Open a letter' }));

      expect(onOpenLetter).toHaveBeenCalledTimes(2);
      expect(screen.getByLabelText('w, first letter')).toBeOnTheScreen();
      expect(screen.getByLabelText('e, second letter')).toBeOnTheScreen();
      expect(screen.getByLabelText('third letter, empty')).toBeOnTheScreen();
      expect(screen.getByTestId('game-lives')).toHaveAccessibleName('Lives: 5 of 5');
    });

    it('answers with the text typed and says it is right', async () => {
      const onAnswer = jest.fn();
      await renderRound(onAnswer, jest.fn(), typedRound);

      await fireEvent.changeText(screen.getByLabelText('Your answer'), TYPED);
      await fireEvent.press(screen.getByRole('button', { name: 'Check' }));

      expect(onAnswer).toHaveBeenCalledWith({ form: 'typed', text: TYPED });
      expect(screen.getByRole('header', { name: 'Spot on!' })).toBeTruthy();
      expect(screen.getByTestId('game-typed-box')).toHaveStyle({
        backgroundColor: coreTokens.colors.light.accent,
      });
    });

    it('takes a Life for a wrong Word and says it is wrong', async () => {
      await renderRound(jest.fn(), jest.fn(), typedRound);

      await fireEvent.changeText(screen.getByLabelText('Your answer'), 'well-bred');
      await fireEvent(screen.getByLabelText('Your answer'), 'submitEditing');

      expect(screen.getByRole('header', { name: 'Close. Next one will land.' })).toBeTruthy();
      expect(screen.getByTestId('game-lives')).toHaveAccessibleName('Lives: 4 of 5');
      expect(screen.getByTestId('game-typed-box')).toHaveStyle({
        backgroundColor: coreTokens.colors.light.tile,
      });
    });
  });

  describe('a timed Game', () => {
    /** A Round of a mode that moves on, 60 seconds of play, with no Lives, its clock running. */
    const timed: PlayingGame = {
      ...first,
      ...inMode(timedMode),
      roundLimit: undefined,
      lives: undefined,
      livesAtStart: undefined,
      timeLimit: 60_000,
      time: { left: 60_000, endsAt: new Date('2026-10-26T09:01:00Z') },
    };

    /** The Round on the screen with the time the screen ticks, which a test changes by `rerender`. */
    function TimedRound({ game, timeLeft }: { game: PlayingGame; timeLeft: number }) {
      return (
        <SafeAreaProvider initialMetrics={metrics}>
          <EditionProvider edition={{ locale: 'en' }} strings={strings}>
            <HapticsProvider haptics={haptics}>
              <GameRound
                game={game}
                timeLeft={timeLeft}
                title="Against the clock"
                label="Definition"
                onAnswer={jest.fn()}
                onNext={jest.fn()}
                onLeave={jest.fn()}
                onOpenLetter={jest.fn()}
              />
            </HapticsProvider>
          </EditionProvider>
        </SafeAreaProvider>
      );
    }

    /** The Game gone on to its next Round with the current one answered as given, as a mode that moves on does. */
    function movedOn(game: PlayingGame, right: boolean): PlayingGame {
      const { round } = answeredPick(game, { form: 'pick', option: right ? CORRECT : 0 });
      const { answer } = round;
      if (answer === undefined) throw new Error('No answer');
      const entry = { kind: 'word', id: 'w_candid' } as PlayedRound['entry'];
      return {
        ...game,
        round: { ...game.round, number: game.round.number + 1 },
        roundsPassed: game.roundsPassed + 1,
        played: [...game.played, { ...round, answer, entry, right }],
      };
    }

    it('shows the countdown in place of the Round until it ends, with its ✕', async () => {
      const counting: PlayingGame = {
        ...timed,
        time: { left: 60_000, endsAt: undefined },
        countdown: { left: 3000, endsAt: new Date('2026-10-26T09:00:03Z') },
      };
      await render(<TimedRound game={counting} timeLeft={60_000} />);

      expect(screen.getByTestId('game-countdown')).toHaveTextContent('3');
      expect(screen.queryByText('open and honest')).not.toBeOnTheScreen();
      expect(screen.queryByText('candid')).not.toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Leave the Game' })).toBeOnTheScreen();

      await screen.rerender(<TimedRound game={timed} timeLeft={60_000} />);

      expect(screen.queryByTestId('game-countdown')).not.toBeOnTheScreen();
      expect(screen.getByText('open and honest')).toBeOnTheScreen();
    });

    it('shows the time a mistake took by the timer while its answer shows', async () => {
      const wrong = answeredPick(timed, { form: 'pick', option: 0 });
      const lost: PlayingGame =
        wrong.status === 'answered' && wrong.answered.kind === 'wrong'
          ? { ...wrong, answered: { ...wrong.answered, timeLost: 3000 } }
          : wrong;
      await render(<TimedRound game={lost} timeLeft={37_000} />);

      expect(screen.getByTestId('game-timer-lost')).toHaveTextContent('−3 s');

      await screen.rerender(<TimedRound game={movedOn(timed, false)} timeLeft={37_000} />);

      expect(screen.queryByTestId('game-timer-lost')).not.toBeOnTheScreen();
    });

    it('shows the time left in its own row under the Rounds passed, and no Lives', async () => {
      await render(<TimedRound game={timed} timeLeft={39_200} />);

      expect(screen.getByRole('timer', { name: '40 seconds left' })).toHaveTextContent('40 s');
      expect(screen.getByTestId('game-progress')).toHaveTextContent('Passed: 0');
      expect(screen.queryByTestId('game-lives')).not.toBeOnTheScreen();
      expect(screen.queryByTestId('game-life-0')).not.toBeOnTheScreen();
      expect(screen.getByRole('header', { name: 'Against the clock' })).toBeOnTheScreen();
    });

    it('plays the haptic of each answer as the next Round comes at once, with no sheet', async () => {
      success.mockClear();
      warning.mockClear();
      const { rerender } = await render(<TimedRound game={timed} timeLeft={60_000} />);
      const right = movedOn(timed, true);

      await rerender(<TimedRound game={right} timeLeft={58_000} />);

      expect(success).toHaveBeenCalledTimes(1);
      expect(warning).not.toHaveBeenCalled();

      await rerender(<TimedRound game={movedOn(right, false)} timeLeft={56_000} />);

      expect(success).toHaveBeenCalledTimes(1);
      expect(warning).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId('game-next')).not.toBeOnTheScreen();
    });

    // Owner pass 08.12 (iPhone SE): the banner covered the right answer, the 4th option, in «На час».
    it('keeps the banner’s room under its options from the Round’s start, as an untimed Round does', async () => {
      await render(<TimedRound game={timed} timeLeft={60_000} />);
      await act(async () => {
        await new Promise((done) => setTimeout(done, 600));
      });

      expect(getAnimatedStyle(screen.getByTestId('game-banner-room')).height).toBeGreaterThan(0);
    });

    // Owner pass 08.12 (iPhone SE): the next question opened already scrolled down.
    it('starts each Round’s question at its top, and flashes the scroll indicator of one taller than its room', async () => {
      const flash = jest.spyOn(ScrollView.prototype, 'flashScrollIndicators');
      const { rerender } = await render(<TimedRound game={timed} timeLeft={60_000} />);
      await fireEvent(screen.getByTestId('game-round-scroll'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 540 } },
      });
      const first = screen.getByTestId('game-question-scroll');
      await fireEvent(first, 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 343, height: 100 } },
      });
      await fireEvent(first, 'contentSizeChange', 343, 200);

      expect(flash).toHaveBeenCalledTimes(1);

      await rerender(<TimedRound game={movedOn(timed, true)} timeLeft={58_000} />);

      // A new scroll, not the one the reader scrolled: it starts at its top.
      expect(screen.getByTestId('game-question-scroll')).not.toBe(first);
      flash.mockRestore();
    });

    // QA 10.12: on iPhone SE a long Definition showed three lines of the text face and read as cut.
    it('sets a question taller than its room in the smaller face, and keeps it whole in its scroll', async () => {
      const { rerender } = await render(<TimedRound game={timed} timeLeft={60_000} />);
      await fireEvent(screen.getByTestId('game-round-scroll'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 540 } },
      });
      const promptText = () => screen.getByText('open and honest');
      expect(promptText()).toHaveStyle({ fontSize: 26 });

      const question = screen.getByTestId('game-question-scroll');
      await fireEvent(question, 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 343, height: 100 } },
      });
      await fireEvent(question, 'contentSizeChange', 343, 200);

      expect(promptText()).toHaveStyle({ fontSize: 17 });
      expect(screen.getByText('open and honest')).not.toHaveProp(
        'numberOfLines',
        expect.anything(),
      );

      // The next Round starts again in the full face.
      await rerender(<TimedRound game={movedOn(timed, true)} timeLeft={58_000} />);
      expect(promptText()).toHaveStyle({ fontSize: 26 });
    });

    // Owner 24.12 (iPhone SE): a long Definition was cut over the empty room kept for the banner.
    it('gives a long question the banner’s room until the answer, then takes it back', async () => {
      const { rerender } = await render(<TimedRound game={timed} timeLeft={60_000} />);
      await act(async () => {
        await new Promise((done) => setTimeout(done, 600));
      });
      const animated = () => getAnimatedStyle(screen.getByTestId('game-banner-room'));
      expect(animated().flexShrink).toBeGreaterThan(1000);
      expect(animated().minHeight).toBe(0);

      const shown = answeredPick(timed, { form: 'pick', option: 0 });
      if (shown.status !== 'answered') throw new Error('Not answered');
      await rerender(<TimedRound game={{ ...shown, banner: true }} timeLeft={59_000} />);
      await act(async () => {
        await new Promise((done) => setTimeout(done, 1000));
      });
      // The room given to the question stays its own until the banner is measured and needs it.
      expect(animated().minHeight).toBe(0);
      await fireEvent(screen.getByTestId('game-answer-banner'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 90 } },
      });
      await act(async () => {
        await new Promise((done) => setTimeout(done, 1000));
      });
      expect(animated().minHeight).toBeGreaterThan(0);
      expect(animated().minHeight).toBeLessThan(90);
    });

    it('ends a question whose room the banner took on a whole line', async () => {
      const shown = answeredPick(timed, { form: 'pick', option: 0 });
      if (shown.status !== 'answered') throw new Error('Not answered');
      await render(<TimedRound game={{ ...shown, banner: true }} timeLeft={59_000} />);
      await fireEvent(screen.getByTestId('game-round-scroll'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 540 } },
      });
      const question = screen.getByTestId('game-question-scroll');
      await fireEvent(question, 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 343, height: 100 } },
      });
      await fireEvent(question, 'contentSizeChange', 343, 200);

      // It fitted until the answer, so its face never shrinks under the reader (iPhone SE, 27.12).
      expect(screen.getByText('open and honest')).toHaveStyle({ fontSize: 26 });
      // One line of the 100 points, at the text's largest scale, 1.5.
      expect(screen.getByTestId('game-question-scroll')).toHaveStyle({ maxHeight: 34 * 1.5 });
    });

    it('plays no lost Life after a wrong answer: the Game has no Lives', async () => {
      impactMedium.mockClear();
      const { rerender } = await render(<TimedRound game={timed} timeLeft={60_000} />);

      await rerender(<TimedRound game={movedOn(timed, false)} timeLeft={58_000} />);
      await act(async () => {
        await new Promise((done) => setTimeout(done, 300));
      });

      expect(impactMedium).not.toHaveBeenCalled();
    });
  });

  describe('the feedback of an answer', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      // Reduce Motion off, whatever a test before turned on.
      jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    });

    afterEach(() => {
      jest.useRealTimers();
      jest.restoreAllMocks();
    });

    /** What an option, a Life, the progress bar's filled part or the banner's room shows now. */
    function styleOf(element: Shown) {
      const { backgroundColor, opacity, flex, height, transform } = getAnimatedStyle(element);
      return {
        backgroundColor,
        height,
        opacity,
        flex,
        transform: transform as { translateX?: number; scale?: number }[] | undefined,
        translateY: (transform as { translateY?: number }[] | undefined)?.find(
          (one) => one.translateY !== undefined,
        )?.translateY,
      };
    }

    const { accent, surfaceSunken, tile } = coreTokens.colors.light;
    /** The face of the option at that place, which turns red or sinks. */
    const optionFace = (place: number) => screen.getByTestId(`game-option-${String(place)}-face`);
    /** What moves the option at that place: its pop, its drop or its fade. */
    const optionMotion = (place: number) =>
      screen.getByTestId(`game-option-${String(place)}-motion`);
    const step = (element: Shown, key: 'translateX' | 'scale') =>
      styleOf(element).transform?.find((one) => one[key] !== undefined)?.[key];
    /** The Life at that place, which pops when lost, and its fill, which fades. */
    const life = (place: number) =>
      screen.getByTestId(`game-life-${String(place)}`, { includeHiddenElements: true });
    const lifeFill = (place: number) =>
      screen.getByTestId(`game-life-${String(place)}-fill`, { includeHiddenElements: true });

    async function wait(ms: number) {
      await act(() => {
        jest.advanceTimersByTime(ms);
      });
    }

    it('turns a right answer red and pops it', async () => {
      await renderRound();
      expect(optionFace(CORRECT)).toHaveStyle({ backgroundColor: tile });

      await fireEvent.press(screen.getByRole('button', { name: 'candid' }));
      await wait(150);
      expect(step(optionMotion(CORRECT), 'scale')).not.toBe(1);
      await wait(1000);

      expect(optionFace(CORRECT)).toHaveStyle({ backgroundColor: accent });
      expect(step(optionMotion(CORRECT), 'scale')).toBe(1);
      expect(step(optionMotion(CORRECT), 'translateX')).toBeUndefined();
    });

    it('sinks a wrong choice, drops it and fades the others', async () => {
      await renderRound();

      await fireEvent.press(screen.getByRole('button', { name: 'brittle' }));
      await wait(1000);

      expect(optionFace(1)).toHaveStyle({ backgroundColor: surfaceSunken });
      expect(styleOf(optionMotion(1)).translateY).toBe(3);
      expect(optionFace(CORRECT)).toHaveStyle({ backgroundColor: accent });
      expect(styleOf(optionMotion(0)).opacity).toBeCloseTo(0.45);
      expect(optionFace(0)).toHaveStyle({ backgroundColor: tile });
    });

    it('moves no wrong choice and, once it has filled, pops the lost Life and empties it', async () => {
      await renderRound();

      await fireEvent.press(screen.getByRole('button', { name: 'brittle' }));
      for (const ms of [60, 60, 60]) {
        await wait(ms);
        expect(step(optionMotion(1), 'translateX')).toBeUndefined();
      }

      // The Life jumps once the choice has filled, 200 ms after the answer.
      await wait(100);
      expect(step(life(4), 'scale')).not.toBe(1);
      await wait(600);
      expect(step(life(4), 'scale')).toBe(1);
      expect(styleOf(lifeFill(4)).opacity).toBe(0);
      expect(styleOf(lifeFill(3)).opacity).toBe(1);
    });

    it('warns at a wrong choice, then plays the lost Life once it has filled', async () => {
      warning.mockClear();
      impactMedium.mockClear();
      await renderRound();

      await fireEvent.press(screen.getByRole('button', { name: 'brittle' }));
      expect(warning).toHaveBeenCalledTimes(1);
      expect(impactMedium).not.toHaveBeenCalled();
      await wait(250);

      expect(impactMedium).toHaveBeenCalledTimes(1);
    });

    it('pops the lost Life when the Round says the Life is lost', async () => {
      await renderRound(jest.fn(), jest.fn(), {
        ...first,
        round: { ...first.round, lifeLostAfter: 400 },
      });

      await fireEvent.press(screen.getByRole('button', { name: 'brittle' }));
      await wait(350);
      expect(step(life(4), 'scale')).toBe(1);
      await wait(100);
      expect(step(life(4), 'scale')).not.toBe(1);
    });

    it('slides the answer banner in once it is measured, so its slab rises with its text', async () => {
      const shown = answeredPick(first, { form: 'pick', option: 0 });
      if (shown.status !== 'answered') throw new Error('Not answered');
      await renderRound(jest.fn(), jest.fn(), { ...shown, banner: true });
      const banner = () => styleOf(screen.getByTestId('game-answer-banner')).translateY;
      const below = banner();
      expect(below).toBeGreaterThan(0);

      await wait(1000);
      expect(banner()).toBe(below);
      await fireEvent(screen.getByTestId('game-answer-banner'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 240 } },
      });
      await wait(1000);
      expect(banner()).toBe(0);
    });

    // Speed list 26.12: from the window's height the toast's overshoot showed a strip of ground under the banner.
    it('slides the banner in from its own height, not the window’s', async () => {
      const shown = answeredPick(first, { form: 'pick', option: 0 });
      if (shown.status !== 'answered') throw new Error('Not answered');
      await renderRound(jest.fn(), jest.fn(), { ...shown, banner: true });
      const banner = () => styleOf(screen.getByTestId('game-answer-banner')).translateY;

      await fireEvent(screen.getByTestId('game-answer-banner'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 240 } },
      });
      await wait(16);
      expect(banner()).toBeGreaterThan(0);
      expect(banner()).toBeLessThanOrEqual(240);
      await wait(1000);
      expect(banner()).toBe(0);
    });

    // Owner 27.12 (24.5): after «Далі» the banner was gone in one frame.
    describe('once the Game moves on from a wrong answer', () => {
      const next: PlayingGame = { ...first, round: { ...first.round, number: 2 }, roundsPassed: 1 };
      const banner = () =>
        screen.queryByTestId('game-answer-banner', { includeHiddenElements: true });
      const round = (game: PlayingGame, onAnswer: (given: GivenAnswer) => void) => (
        <SafeAreaProvider initialMetrics={metrics}>
          <EditionProvider edition={{ locale: 'en' }} strings={strings}>
            <HapticsProvider haptics={haptics}>
              <InterfaceSoundsProvider sounds={{ play }}>
                <GameRound
                  game={game}
                  title="Guess the word"
                  label="Definition"
                  onAnswer={onAnswer}
                  onNext={jest.fn()}
                  onLeave={jest.fn()}
                  onOpenLetter={jest.fn()}
                />
              </InterfaceSoundsProvider>
            </HapticsProvider>
          </EditionProvider>
        </SafeAreaProvider>
      );
      async function movedOn(onAnswer: (given: GivenAnswer) => void = jest.fn()) {
        const shown = answeredPick(first, { form: 'pick', option: 0 });
        if (shown.status !== 'answered') throw new Error('Not answered');
        const view = await render(round({ ...shown, banner: true }, onAnswer));
        await fireEvent(screen.getByTestId('game-answer-banner'), 'layout', {
          nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 240 } },
        });
        await wait(1000);
        await view.rerender(round(next, onAnswer));
      }

      it('slides the banner down in 0.2 s over the next Round, which shows at once', async () => {
        await movedOn();
        expect(screen.getByRole('button', { name: 'brittle' })).toBeOnTheScreen();
        expect(screen.queryByTestId('game-answer-banner')).toBeNull();

        await wait(100);
        const sinking = banner();
        if (sinking === null) throw new Error('The banner is gone in one frame');
        expect(styleOf(sinking)).toMatchObject({ opacity: 1 });
        expect(styleOf(sinking).translateY).toBeGreaterThan(0);
        expect(styleOf(sinking).translateY).toBeLessThan(240);
        await wait(100);

        expect(banner()).toBeNull();
      });

      it('takes no tap while it leaves', async () => {
        await movedOn();

        expect(
          screen.getByTestId('game-answer-banner', { includeHiddenElements: true }),
        ).toHaveProp('pointerEvents', 'none');
        const tap = screen.queryByTestId('game-answer-banner-tap');
        if (tap !== null) expect(tap).toHaveProp('pointerEvents', 'none');
      });

      it('only fades with Reduce Motion', async () => {
        jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
        await movedOn();

        await wait(150);
        const fading = banner();
        if (fading === null) throw new Error('The banner is gone in one frame');
        expect(styleOf(fading).translateY).toBe(0);
        expect(styleOf(fading).opacity).toBeGreaterThan(0);
        expect(styleOf(fading).opacity).toBeLessThan(1);
        await wait(150);

        expect(banner()).toBeNull();
      });
    });

    // Speed list 26.12: at a Game's start the options drifted up while the room grew from nothing.
    it('stands the banner’s room at its height from a Round’s first frame', async () => {
      await renderRound();
      const room = () => styleOf(screen.getByTestId('game-banner-room')).height;
      const first = room();

      await wait(1000);
      expect(first).toBeGreaterThan(0);
      expect(room()).toBe(first);
    });

    // Owner 07.12: the question and the options jumped up as the banner came in.
    it('keeps the banner’s room under a Round before its answer, so the answer moves nothing', async () => {
      await renderRound();

      await wait(1000);
      expect(styleOf(screen.getByTestId('game-banner-room')).height).toBeGreaterThan(0);
    });

    it('opens room under the options as tall as the banner, less the Round’s own foot, so the banner covers none', async () => {
      const shown = answeredPick(first, { form: 'pick', option: 0 });
      if (shown.status !== 'answered') throw new Error('Not answered');
      await renderRound(jest.fn(), jest.fn(), { ...shown, banner: true });

      await fireEvent(screen.getByTestId('game-answer-banner'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 240 } },
      });
      await wait(1000);
      expect(styleOf(screen.getByTestId('game-banner-room')).height).toBe(240 - space[6]);
    });

    // App pass 06.12: on iPhone SE «МИМО» covered the lower options and the question rose under the header.
    it('opens a banner room less the tighter Round’s foot on the smallest phone', async () => {
      const window = Dimensions.get('window');
      Dimensions.set({ window: { ...window, height: 667 } });
      try {
        const shown = answeredPick(first, { form: 'pick', option: 0 });
        if (shown.status !== 'answered') throw new Error('Not answered');
        await renderRound(jest.fn(), jest.fn(), { ...shown, banner: true });
        await fireEvent(screen.getByTestId('game-answer-banner'), 'layout', {
          nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 300 } },
        });
        await wait(1000);
        expect(styleOf(screen.getByTestId('game-banner-room')).height).toBe(
          300 - roundShort.padding,
        );
      } finally {
        Dimensions.set({ window });
      }
    });

    // Owner 24.12 (iPhone SE): «МИМО» covered the last option, as the scroll ran before the room had grown.
    it('sets a question of five lines or more in the smaller face on the smallest phone alone', async () => {
      const window = Dimensions.get('window');
      const prompt = 'a long question '.repeat(8).trim();
      const long = { ...first, round: { ...first.round, prompt } };
      const tall = await renderRound(jest.fn(), jest.fn(), long);
      expect(screen.getByText(prompt)).toHaveStyle({ fontSize: 26 });
      await tall.unmount();

      Dimensions.set({ window: { ...window, height: 667 } });
      try {
        await renderRound(jest.fn(), jest.fn(), long);
        expect(screen.getByText(prompt)).toHaveStyle({ fontSize: 17 });
      } finally {
        Dimensions.set({ window });
      }
    });

    describe('a Round taller than the room over its banner', () => {
      const layout = (y: number, height: number) => ({
        nativeEvent: { layout: { x: 0, y, width: 375, height } },
      });
      const labelOpacity = () => styleOf(screen.getByTestId('game-round-label')).opacity;
      const answeredTall = async (contentHeight: number) => {
        const shown = answeredPick(first, { form: 'pick', option: 0 });
        if (shown.status !== 'answered') throw new Error('Not answered');
        await renderRound(jest.fn(), jest.fn(), { ...shown, banner: true });
        const scroll = screen.getByTestId('game-round-scroll');
        await fireEvent(scroll, 'layout', layout(0, 560));
        await fireEvent(screen.getByTestId('game-question-top'), 'layout', layout(12, 0));
        await fireEvent(screen.getByTestId('game-round-label'), 'layout', layout(12, 14));
        await fireEvent(scroll, 'contentSizeChange', 375, 565);
        await fireEvent(screen.getByTestId('game-answer-banner'), 'layout', layout(0, 160));
        const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
        await fireEvent(scroll, 'contentSizeChange', 375, contentHeight);
        await wait(1000);
        const last = scrollTo.mock.lastCall;
        scrollTo.mockRestore();
        return last;
      };

      it('rises to its foot once the room has grown, its label whole', async () => {
        expect(await answeredTall(570)).toEqual([{ y: 10, animated: true }]);
        expect(labelOpacity()).toBe(1);
      });

      it('hides the label it rises past, so none is cut in half', async () => {
        expect(await answeredTall(580)).toEqual([{ y: 20, animated: true }]);
        expect(labelOpacity()).toBe(0);
      });

      it('rises no further than its question, which stays in sight', async () => {
        expect(await answeredTall(700)).toEqual([{ y: 26 + space[5], animated: true }]);
      });

      // Speed list 26.12: each new height of the growing room started the same scroll again.
      it('asks no scroll again for a place it already rises to', async () => {
        await answeredTall(700);
        const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
        await fireEvent(screen.getByTestId('game-round-scroll'), 'contentSizeChange', 375, 720);
        await wait(1000);
        const calls = scrollTo.mock.calls.length;
        scrollTo.mockRestore();

        expect(calls).toBe(0);
      });

      it('rises at once with Reduce Motion', async () => {
        jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
        expect(await answeredTall(700)).toEqual([{ y: 26 + space[5], animated: false }]);
      });

      // Owner 24.12 (iPhone SE, largest text): a right option low in the list stayed under «МИМО».
      it('rises past its question when the right option would stay under the banner', async () => {
        const shown = answeredPick(first, { form: 'pick', option: 0 });
        if (shown.status !== 'answered') throw new Error('Not answered');
        await renderRound(jest.fn(), jest.fn(), { ...shown, banner: true });
        const scroll = screen.getByTestId('game-round-scroll');
        await fireEvent(scroll, 'layout', layout(0, 560));
        await fireEvent(screen.getByTestId('game-question-top'), 'layout', layout(12, 0));
        await fireEvent(screen.getByTestId('game-round-label'), 'layout', layout(12, 14));
        await fireEvent(screen.getByTestId('game-options'), 'layout', layout(200, 420));
        await fireEvent(
          screen.getByTestId(`game-option-${String(CORRECT)}-place`),
          'layout',
          layout(220, 100),
        );
        await fireEvent(screen.getByTestId('game-answer-banner'), 'layout', layout(0, 160));
        const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
        await fireEvent(scroll, 'contentSizeChange', 375, 800);

        // The option's foot at 520 stands on the banner's top, at 400 of the 560.
        expect(scrollTo).toHaveBeenLastCalledWith({ y: 120, animated: true });
        scrollTo.mockRestore();
      });
    });

    it('keeps the room of a taller banner under a shorter one, so a later answer moves nothing (app pass 07.12)', async () => {
      const shown = answeredPick(first, { form: 'pick', option: 0 });
      if (shown.status !== 'answered') throw new Error('Not answered');
      await renderRound(jest.fn(), jest.fn(), { ...shown, banner: true });
      const banner = screen.getByTestId('game-answer-banner');
      await fireEvent(banner, 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 400 } },
      });
      await fireEvent(banner, 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 120 } },
      });
      await wait(1000);

      expect(styleOf(screen.getByTestId('game-banner-room')).height).toBe(400 - space[6]);
    });

    describe('with Reduce Motion', () => {
      beforeEach(() => {
        jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
      });

      it('slides no banner in before the system says Reduce Motion is on, and stands it in place once it does', async () => {
        let answer: (on: boolean) => void = () => undefined;
        jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockReturnValue(
          new Promise((resolve) => {
            answer = resolve;
          }),
        );
        const shown = answeredPick(first, { form: 'pick', option: 0 });
        if (shown.status !== 'answered') throw new Error('Not answered');
        await renderRound(jest.fn(), jest.fn(), { ...shown, banner: true });
        const banner = () => styleOf(screen.getByTestId('game-answer-banner')).translateY;
        const below = banner();

        await wait(100);
        expect(banner()).toBe(below);

        await act(async () => {
          answer(true);
          await Promise.resolve();
        });
        expect(banner()).toBe(0);
      });

      it('turns a right answer red in place, popping nothing', async () => {
        await renderRound();

        await fireEvent.press(screen.getByRole('button', { name: 'candid' }));
        for (const ms of [100, 100, 600]) {
          await wait(ms);
          expect(step(optionMotion(CORRECT), 'scale')).toBeUndefined();
        }

        expect(optionFace(CORRECT)).toHaveStyle({ backgroundColor: accent });
      });

      it('sinks a wrong choice in place and fades the lost Life without a pop', async () => {
        await renderRound();

        await fireEvent.press(screen.getByRole('button', { name: 'brittle' }));
        for (const ms of [60, 60, 60, 60, 60]) {
          await wait(ms);
          expect(styleOf(optionMotion(1)).translateY).toBeUndefined();
        }
        expect(optionFace(1)).toHaveStyle({ backgroundColor: surfaceSunken });

        for (const ms of [100, 100, 100]) {
          await wait(ms);
          expect(step(life(4), 'scale')).toBe(1);
        }
        expect(styleOf(lifeFill(4)).opacity).toBe(0);
      });
    });
  });

  describe('fast taps', () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    /** The Round of the Game, drawn again as the Game moves on. */
    function round(game: PlayingGame, onAnswer: (given: GivenAnswer) => void) {
      return (
        <SafeAreaProvider initialMetrics={metrics}>
          <EditionProvider edition={{ locale: 'en' }} strings={strings}>
            <HapticsProvider haptics={haptics}>
              <InterfaceSoundsProvider sounds={{ play }}>
                <GameRound
                  game={game}
                  title="Definitions"
                  label="Definition"
                  onAnswer={onAnswer}
                  onNext={jest.fn()}
                  onLeave={jest.fn()}
                  onOpenLetter={jest.fn()}
                />
              </InterfaceSoundsProvider>
            </HapticsProvider>
          </EditionProvider>
        </SafeAreaProvider>
      );
    }

    it('takes no answer on the options of the next Round while they rise in, then takes one', async () => {
      const wait = clock();
      const onAnswer = jest.fn();
      const view = await render(round(first, onAnswer));
      const next: PlayingGame = { ...first, round: { ...first.round, number: 2 }, roundsPassed: 1 };

      await view.rerender(round(next, onAnswer));
      wait(100);
      await fireEvent.press(screen.getByRole('button', { name: 'candid' }));
      expect(onAnswer).not.toHaveBeenCalled();

      wait(ROUND_HOLD);
      await fireEvent.press(screen.getByRole('button', { name: 'candid' }));
      expect(onAnswer).toHaveBeenCalledTimes(1);
    });

    // Review 25.12: an impatient tap on «1» answered the first Round of «На час» and cost 3 seconds.
    it('takes no answer on the first Round while its options rise in after the countdown', async () => {
      const wait = clock();
      const onAnswer = jest.fn();
      const counting: PlayingGame = {
        ...first,
        countdown: { left: 3000, endsAt: new Date('2026-10-26T09:00:03Z') },
      };
      const view = await render(round(counting, onAnswer));
      wait(3000);

      await view.rerender(round(first, onAnswer));
      await fireEvent.press(screen.getByRole('button', { name: 'candid' }));
      expect(onAnswer).not.toHaveBeenCalled();

      wait(ROUND_HOLD);
      await fireEvent.press(screen.getByRole('button', { name: 'candid' }));
      expect(onAnswer).toHaveBeenCalledTimes(1);
    });

    it('takes an answer on the first Round at once', async () => {
      clock();
      const onAnswer = jest.fn();
      await render(round(first, onAnswer));

      await fireEvent.press(screen.getByRole('button', { name: 'candid' }));

      expect(onAnswer).toHaveBeenCalledTimes(1);
    });
  });

  describe('the answered Round', () => {
    it('marks a right answer on its option alone, with no banner and no sheet (owner 26.12)', async () => {
      const shown = answeredPick(first, { form: 'pick', option: CORRECT });
      if (shown.status !== 'answered') throw new Error('Not answered');
      await renderRound(jest.fn(), jest.fn(), { ...shown, banner: true });

      expect(screen.getByRole('button', { name: 'candid, Right' })).toBeOnTheScreen();
      expect(screen.queryByTestId('game-answer-banner')).toBeNull();
      expect(screen.queryByTestId('game-sheet')).toBeNull();
    });

    it('keeps the banner of a wrong answer with a button to the next Round', async () => {
      const shown = answeredPick(first, { form: 'pick', option: 0 });
      if (shown.status !== 'answered') throw new Error('Not answered');
      await renderRound(jest.fn(), jest.fn(), { ...shown, banner: true });

      expect(screen.getByTestId('game-answer-banner')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Next →' })).toBeOnTheScreen();
    });

    it('keeps the banner of a wrong answer to half the screen at the largest text sizes, its answer scrolling inside (app pass 07.12, № 10)', async () => {
      const shown = answeredPick(first, { form: 'pick', option: 0 });
      if (shown.status !== 'answered') throw new Error('Not answered');
      await renderRound(jest.fn(), jest.fn(), { ...shown, banner: true });

      const { height } = Dimensions.get('window');
      expect(
        StyleSheet.flatten(screen.getByTestId('game-answer-banner').props['style']),
      ).toMatchObject({
        maxHeight: height / 2,
      });
      const line = screen.getByTestId('game-answer-banner-line');
      expect(line).toHaveProp('maxFontSizeMultiplier', 1.3);
      expect(
        within(screen.getByTestId('game-answer-banner-line-scroll')).getByTestId(
          'game-answer-banner-line',
        ),
      ).toBe(line);
    });

    // Owner 27.12 (8): «Мимо» said nothing the options and the right answer do not.
    it('heads the banner of a wrong answer with nothing but the right answer, and VoiceOver still says it was wrong', async () => {
      const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
      const reader = jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
      const shown = answeredPick(first, { form: 'pick', option: 0 });
      if (shown.status !== 'answered') throw new Error('Not answered');
      await renderRound(jest.fn(), jest.fn(), {
        ...shown,
        banner: true,
        answered: { kind: 'wrong', answer: 'candid', lastLife: false },
      });

      expect(screen.queryByTestId('game-answer-banner-title')).toBeNull();
      expect(screen.queryByText('Miss')).toBeNull();
      const line = screen.getByTestId('game-answer-banner-line');
      expect(line).toHaveTextContent(/candid/);
      expect(line).toHaveProp('accessibilityLabel', expect.stringMatching(/^Miss .*candid/));
      expect(announce).toHaveBeenCalledWith(expect.stringMatching(/^Miss .*candid/), {
        queue: true,
      });
      announce.mockClear();
      reader.mockResolvedValue(false);
    });

    it('still heads the banner of the answer that took the last Life', async () => {
      const shown = answeredPick(first, { form: 'pick', option: 0 });
      if (shown.status !== 'answered') throw new Error('Not answered');
      await renderRound(jest.fn(), jest.fn(), {
        ...shown,
        banner: true,
        answered: { kind: 'wrong', answer: 'candid', lastLife: true },
      });

      const title = screen.getByTestId('game-answer-banner-title');
      expect(title).toHaveProp('maxFontSizeMultiplier', 1.3);
      expect(screen.getByTestId('game-answer-banner-line')).toHaveTextContent(/candid/);
    });

    it('shows no empty banner when a timed Round’s options show the long right answer', async () => {
      const shown = answeredPick(first, { form: 'pick', option: 0 });
      if (shown.status !== 'answered') throw new Error('Not answered');
      await renderRound(jest.fn(), jest.fn(), {
        ...shown,
        banner: true,
        answered: { kind: 'wrong', answer: 'a person who says what they think', lastLife: false },
        timeLimit: 20_000,
        time: { left: 20_000, endsAt: undefined },
      });

      expect(screen.queryByTestId('game-answer-banner')).toBeNull();
      // Nor does the Round give a banner that is not there its room back.
      expect(getAnimatedStyle(screen.getByTestId('game-banner-room')).minHeight ?? 0).toBe(0);
    });

    // Owner 24.12 (iPhone SE): «МИМО» repeated a long right answer and covered the lower options.
    it.each([
      ['repeats a short right answer', 'candid', true],
      ['leaves out a long one, which its options show', 'a person who says what they think', false],
    ])(
      '%s in the banner of a wrong answer, and VoiceOver reads it',
      async (_, answer, repeated) => {
        const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
        const reader = jest
          .spyOn(AccessibilityInfo, 'isScreenReaderEnabled')
          .mockResolvedValue(true);
        const shown = answeredPick(first, { form: 'pick', option: 0 });
        if (shown.status !== 'answered') throw new Error('Not answered');
        await renderRound(jest.fn(), jest.fn(), {
          ...shown,
          banner: true,
          answered: { kind: 'wrong', answer, lastLife: false },
        });

        expect(screen.queryByTestId('game-answer-banner-line') !== null).toBe(repeated);
        expect(announce).toHaveBeenCalledWith(expect.stringContaining(answer), { queue: true });
        announce.mockClear();
        reader.mockResolvedValue(false);
      },
    );

    it('lights the right option under the banner of a wrong answer too, as the vowel Round does (owner 07.12)', async () => {
      const shown = answeredPick(first, { form: 'pick', option: 0 });
      if (shown.status !== 'answered') throw new Error('Not answered');
      await renderRound(jest.fn(), jest.fn(), { ...shown, banner: true });

      expect(screen.getByRole('button', { name: 'ardent, Your choice' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'candid, Right' })).toBeTruthy();
    });

    it('shows no button on the banner of a wrong answer in a Game with a time limit', async () => {
      const shown = answeredPick(first, { form: 'pick', option: 0 });
      if (shown.status !== 'answered') throw new Error('Not answered');
      await renderRound(jest.fn(), jest.fn(), {
        ...shown,
        banner: true,
        timeLimit: 20_000,
        time: { left: 20_000, endsAt: undefined },
      });
      expect(screen.getByTestId('game-answer-banner')).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Next →' })).toBeNull();
    });

    it('draws the banner’s slab over the whole banner as it is measured, not at a size in percents', async () => {
      const shown = answeredPick(first, { form: 'pick', option: 0 });
      if (shown.status !== 'answered') throw new Error('Not answered');
      await renderRound(jest.fn(), jest.fn(), { ...shown, banner: true });
      const banner = screen.getByTestId('game-answer-banner');
      expect(banner.children).toHaveLength(1);

      await fireEvent(banner, 'layout', { nativeEvent: { layout: { width: 393, height: 180 } } });

      expect(banner.children[0]).toHaveProp('width', 393);
      expect(banner.children[0]).toHaveProp('height', 180 + roundBanner.bleed);
    });

    it('shows the sheet and its button to the next Round when the Core says the Round waits for it', async () => {
      await renderRound(
        jest.fn(),
        jest.fn(),
        answeredPick(first, { form: 'pick', option: CORRECT }),
      );

      expect(screen.queryByTestId('game-answer-banner')).toBeNull();
      expect(screen.getByTestId('game-sheet')).toBeOnTheScreen();
    });
  });

  it('announces a second answer with the same verdict while the sheet of the first still leaves', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockReturnValue();
    announce.mockClear();
    const next: PlayingGame = { ...first, round: { ...first.round, number: 2 } };
    const round = (game: PlayingGame) => (
      <SafeAreaProvider initialMetrics={metrics}>
        <EditionProvider edition={{ locale: 'en' }} strings={strings}>
          <HapticsProvider haptics={haptics}>
            <InterfaceSoundsProvider sounds={{ play }}>
              <GameRound
                game={game}
                title="Definitions"
                label="Definition"
                onAnswer={jest.fn()}
                onNext={jest.fn()}
                onLeave={jest.fn()}
                onOpenLetter={jest.fn()}
              />
            </InterfaceSoundsProvider>
          </HapticsProvider>
        </EditionProvider>
      </SafeAreaProvider>
    );
    const view = await render(round(answered(first, { form: 'pick', option: CORRECT })));
    await view.rerender(round(next));
    await view.rerender(round(answered(next, { form: 'pick', option: CORRECT })));

    expect(announce.mock.calls.filter(([said]) => said.startsWith('Spot on!'))).toHaveLength(2);
    announce.mockRestore();
  });

  describe('VoiceOver reading the answer banner', () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    /** An answered Round under its banner, handing what the banner waits for to `onWaitFor`. */
    async function renderBanner(onWaitFor: (done: Promise<unknown>) => void) {
      const shown = answeredPick(first, { form: 'pick', option: CORRECT });
      if (shown.status !== 'answered') throw new Error('Not answered');
      await render(
        <SafeAreaProvider initialMetrics={metrics}>
          <EditionProvider edition={{ locale: 'en' }} strings={strings}>
            <HapticsProvider haptics={haptics}>
              <InterfaceSoundsProvider sounds={{ play }}>
                <GameRound
                  game={{ ...shown, banner: true }}
                  title="Definitions"
                  label="Definition"
                  onAnswer={jest.fn()}
                  onNext={jest.fn()}
                  onLeave={jest.fn()}
                  onOpenLetter={jest.fn()}
                  onWaitFor={onWaitFor}
                />
              </InterfaceSoundsProvider>
            </HapticsProvider>
          </EditionProvider>
        </SafeAreaProvider>,
      );
    }

    /** An answered Round under its banner, the Game's own or with a time limit, `onNext` its move on. */
    async function renderTapped(onNext: () => void, right: boolean, timed = false) {
      const shown = answeredPick(first, { form: 'pick', option: right ? CORRECT : 0 });
      if (shown.status !== 'answered') throw new Error('Not answered');
      const game: PlayingGame = timed
        ? { ...shown, banner: true, timeLimit: 60_000, time: { left: 50_000, endsAt: undefined } }
        : { ...shown, banner: true };
      await render(
        <SafeAreaProvider initialMetrics={metrics}>
          <EditionProvider edition={{ locale: 'en' }} strings={strings}>
            <HapticsProvider haptics={haptics}>
              <InterfaceSoundsProvider sounds={{ play }}>
                <GameRound
                  game={game}
                  title="Definitions"
                  label="Definition"
                  onAnswer={jest.fn()}
                  onNext={onNext}
                  onLeave={jest.fn()}
                  onOpenLetter={jest.fn()}
                />
              </InterfaceSoundsProvider>
            </HapticsProvider>
          </EditionProvider>
        </SafeAreaProvider>,
      );
    }

    it.each([
      ['a right answer', true, false],
      ['a wrong answer with Next →', false, false],
      ['a right answer against the clock', true, true],
      ['a wrong answer against the clock', false, true],
    ])(
      'moves on at once at a tap anywhere on the screen under the banner of %s',
      async (_, right, timed) => {
        jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
        const wait = clock();
        const onNext = jest.fn();
        await renderTapped(onNext, right, timed);
        const tap = await screen.findByTestId('game-answer-banner-tap');

        wait(BANNER_HOLD);
        await fireEvent.press(tap);

        expect(onNext).toHaveBeenCalledTimes(1);
      },
    );

    it('lays the tap anywhere over the Round’s body alone, so the ✕ above it still asks to leave', async () => {
      jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
      await renderTapped(jest.fn(), false);
      const body = screen.getByTestId('game-round-body');

      expect(within(body).getByTestId('game-answer-banner-tap')).toBeOnTheScreen();
      expect(within(body).queryByTestId('game-exit')).toBeNull();
      await fireEvent.press(screen.getByTestId('game-exit'));
      expect(screen.getByTestId('game-exit-dialog')).toBeOnTheScreen();
    });

    it('takes no tap anywhere, nor its Next →, while the banner slides in over the last option', async () => {
      jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
      const wait = clock();
      const onNext = jest.fn();
      await renderTapped(onNext, false);
      const tap = await screen.findByTestId('game-answer-banner-tap');

      wait(100);
      await fireEvent.press(tap);
      await fireEvent.press(screen.getByRole('button', { name: 'Next →' }));
      expect(onNext).not.toHaveBeenCalled();

      wait(BANNER_HOLD);
      await fireEvent.press(screen.getByRole('button', { name: 'Next →' }));
      expect(onNext).toHaveBeenCalledTimes(1);
    });

    it('takes no tap anywhere with VoiceOver on: the banner moves on by itself or on Next → alone', async () => {
      jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
      const onNext = jest.fn();
      await renderTapped(onNext, false);
      await act(async () => {
        await Promise.resolve();
      });

      expect(screen.queryByTestId('game-answer-banner-tap')).toBeNull();
      expect(screen.getByRole('button', { name: 'Next →' })).toBeOnTheScreen();
      expect(onNext).not.toHaveBeenCalled();
    });

    it('lets the Round move on when the check for VoiceOver fails', async () => {
      jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockRejectedValue(new Error('no'));
      const waited: Promise<unknown>[] = [];
      await renderBanner((done) => {
        waited.push(done);
      });

      expect(waited).toHaveLength(1);
      await expect(waited[0]).resolves.toBeUndefined();
    });

    it('holds the Round until VoiceOver has finished reading this banner, not another announcement', async () => {
      jest.replaceProperty(Platform, 'OS', 'ios');
      jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
      jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions').mockReturnValue();
      const finished: ((announcement: string) => void)[] = [];
      jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation((event, handler) => {
        if (event === 'announcementFinished') {
          finished.push((announcement) => {
            handler({ announcement, success: true });
          });
        }
        return { remove: () => undefined };
      });
      let read = false;
      await renderBanner((done) => {
        void done.then(() => {
          read = true;
        });
      });
      await waitFor(() => {
        expect(finished).toHaveLength(1);
      });

      await act(async () => {
        finished[0]?.('Miss Close. The right one: banana');
        await Promise.resolve();
      });
      expect(read).toBe(false);

      await act(async () => {
        finished[0]?.('Spot on!');
        await Promise.resolve();
      });
      expect(read).toBe(true);
    });
  });

  describe('leaving', () => {
    it('asks before it leaves, and shows no dialog until the ✕ is pressed', async () => {
      const onLeave = jest.fn();
      await renderRound(jest.fn(), onLeave);

      // The dialog slides away before it unmounts.
      await waitFor(() => {
        expect(screen.queryByText('Leave?')).not.toBeOnTheScreen();
      });

      await fireEvent.press(screen.getByRole('button', { name: 'Leave the Game' }));

      expect(screen.getByText('Leave?')).toBeOnTheScreen();
      expect(screen.getByText('The Game ends.')).toBeOnTheScreen();
      expect(onLeave).not.toHaveBeenCalled();
    });

    it('leaves when the reader confirms, and closes the dialog', async () => {
      const onLeave = jest.fn();
      await renderRound(jest.fn(), onLeave);
      await fireEvent.press(screen.getByRole('button', { name: 'Leave the Game' }));

      await fireEvent.press(screen.getByTestId('game-exit-dialog-destructive'));

      expect(onLeave).toHaveBeenCalledTimes(1);
      // The dialog slides away before it unmounts.
      await waitFor(() => {
        expect(screen.queryByText('Leave?')).not.toBeOnTheScreen();
      });
    });

    it('plays on when the reader cancels, and closes the dialog', async () => {
      const onLeave = jest.fn();
      await renderRound(jest.fn(), onLeave);
      await fireEvent.press(screen.getByRole('button', { name: 'Leave the Game' }));

      await fireEvent.press(screen.getByTestId('game-exit-dialog-cancel'));

      expect(onLeave).not.toHaveBeenCalled();
      // The dialog slides away before it unmounts.
      await waitFor(() => {
        expect(screen.queryByText('Leave?')).not.toBeOnTheScreen();
      });
      expect(screen.getByRole('button', { name: 'candid' })).toBeOnTheScreen();
    });
  });
});

describe('the answer sheet', () => {
  /** An Edition's palette as the boards have it: ink and background swap between the Themes, the accent is red. */
  const RED = '#FF3B2F';
  const DARK = '#140C0A';
  const CREAM = '#FFF4E6';
  const boardTokens: DesignTokens = {
    ...coreTokens,
    colors: {
      light: { ...coreTokens.colors.light, background: CREAM, ink: DARK, accent: RED },
      dark: { ...coreTokens.colors.dark, background: DARK, ink: CREAM, accent: RED },
    },
  };

  async function answerIn(colorScheme: ColorScheme, option: string) {
    await render(
      <TokensProvider tokens={boardTokens} colorScheme={colorScheme}>
        <SafeAreaProvider initialMetrics={metrics}>
          <EditionProvider edition={{ locale: 'en' }} strings={strings}>
            <HapticsProvider haptics={haptics}>
              <InterfaceSoundsProvider sounds={{ play }}>
                <Game
                  start={first}
                  onAnswer={jest.fn()}
                  onLeave={jest.fn()}
                  onOpenLetter={jest.fn()}
                />
              </InterfaceSoundsProvider>
            </HapticsProvider>
          </EditionProvider>
        </SafeAreaProvider>
      </TokensProvider>,
    );
    await fireEvent.press(screen.getByRole('button', { name: option }));
  }

  const laidOut = { nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 207 } } };

  it.each([
    ['light', 'candid', DARK],
    ['light', 'brittle', DARK],
    ['dark', 'candid', CREAM],
    ['dark', 'brittle', CREAM],
  ] as const)(
    'rises on one quiet slab in the %s Theme after the answer «%s», right or wrong',
    async (colorScheme, option, ink) => {
      await answerIn(colorScheme, option);
      await fireEvent(screen.getByTestId('game-sheet'), 'layout', laidOut);

      const slab = answerPanelFill(boardTokens.colors[colorScheme], colorScheme);
      expect(JSON.stringify(screen.getByTestId('game-sheet-fill').toJSON())).toContain(
        `"payload":${String(processColor(slab))}`,
      );
      expect(screen.getByTestId('game-answer-card-title')).toHaveStyle({ color: ink });
    },
  );
});

describe('QuickQuestionRound', () => {
  const tip: Tip = {
    kind: 'tip',
    id: 't_frank',
    title: 'Frank or candid?',
    standardForm: 'candid',
    explanation: 'Say «candid» of a friend who says what they think.',
    sources: [],
    gameQuestion: {
      prompt: 'Which word describes a friend who always says what they think?',
      rightAnswer: 'candid',
      wrongAnswers: ['ardent', 'brittle', 'dour'],
    },
    retired: false,
  };

  /** A Quick Question's Round over the Tip as the Core gives it before the pick. */
  const askedOf = (asked: Tip, definition?: string): AskedRound => ({
    form: 'pick',
    prompt: asked.gameQuestion.prompt,
    highlight: undefined,
    gap: undefined,
    labelKind: 'tip',
    definition,
    options: OPTIONS.map((text) => ({ text, stressedVowels: [] })),
    nonStandardForm: asked.nonStandardForm,
  });

  /** The pick of `option` as the Core judges it. */
  const judged = (option: number): QuickQuestionAnswer => ({
    form: 'pick',
    chosen: option,
    correct: CORRECT,
    right: option === CORRECT,
    sheet: { answer: { text: OPTIONS[CORRECT], stressedVowels: [] }, example: undefined },
    entry: tip,
  });

  /** The Quick Question over the Tip in a Feed whose Core judges a pick as `judged` does. */
  function Feed({ tick }: { tick: number }) {
    const [answer, setAnswer] = useState<QuickQuestionAnswer>();
    return (
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <GestureHandlerRootView testID={`feed-${String(tick)}`}>
          <HapticsProvider haptics={haptics}>
            <QuickQuestionRound
              title="Quick question"
              round={askedOf(tip)}
              label="Definition"
              answer={answer}
              onAnswer={(option) => {
                setAnswer(judged(option));
              }}
            />
          </HapticsProvider>
        </GestureHandlerRootView>
      </EditionProvider>
    );
  }

  const renderTip = (
    asked: Tip,
    { definition, given = strings }: { definition?: string; given?: typeof strings } = {},
  ) =>
    render(
      <EditionProvider edition={{ locale: 'en' }} strings={given}>
        <GestureHandlerRootView>
          <HapticsProvider haptics={haptics}>
            <QuickQuestionRound
              title="Quick question"
              round={askedOf(asked, definition)}
              label="Definition"
              answer={undefined}
              onAnswer={jest.fn()}
            />
          </HapticsProvider>
        </GestureHandlerRootView>
      </EditionProvider>,
    );

  describe('the card’s height', () => {
    const ROOM = swipeStampLayout.room + entryCardFrame.shadow;
    const layout = (height: number) => ({
      nativeEvent: { layout: { x: 0, y: 0, width: 300, height } },
    });
    const lay = async ({
      view,
      content,
      room,
    }: {
      view: number;
      content: number;
      room: number;
    }) => {
      // The card's two borders and the room at rest under it, which the page's height counts too.
      await fireEvent(screen.getByTestId('quick-question'), 'layout', layout(500 + 3 + ROOM));
      await fireEvent(screen.getByTestId('quick-question-scroll'), 'layout', layout(view));
      await fireEvent(
        screen.getByTestId('quick-question-scroll'),
        'contentSizeChange',
        300,
        content,
      );
      await fireEvent(screen.getByTestId('quick-question-room'), 'layout', layout(room));
    };
    const roomUnder = async () => {
      await act(async () => {
        await new Promise((done) => setTimeout(done, 400));
      });
      return getAnimatedStyle(screen.getByTestId('quick-question')).paddingBottom;
    };

    it('keeps the Word card’s height while the question and options fit it', async () => {
      await renderTip(tip);
      await lay({ view: 500, content: 500, room: 120 });

      expect(await roomUnder()).toBe(ROOM);
    });

    it('takes the room under the card once they would scroll at that height', async () => {
      await renderTip(tip);
      await lay({ view: 500, content: 560, room: 0 });

      expect(await roomUnder()).toBe(0);
    });

    it('takes its height at once as the card opens, and moves only with the panel', async () => {
      jest.useFakeTimers();
      await render(<Feed tick={0} />);
      await lay({ view: 500, content: 700, room: 0 });
      await act(() => {
        jest.advanceTimersByTime(34);
      });
      const { paddingBottom } = getAnimatedStyle(screen.getByTestId('quick-question'));
      jest.useRealTimers();
      expect(paddingBottom).toBe(0);
    });

    it('measures how far it stands over the window’s foot once its page has settled', async () => {
      const windowHeight = Dimensions.get('window').height;
      const page = 500 + 3 + ROOM;
      // The page's foot is 56 over the window's, the tab bar's height; it is measured 300 too high on its way.
      let y = windowHeight - 56 - page - 300;
      const measure = jest.spyOn(View.prototype, 'measureInWindow').mockImplementation((tell) => {
        (tell as (...at: number[]) => void)(0, y, 375, page);
      });
      const app = (towards: 'heading' | 'settled') => (
        <FeedPage
          page={{ inPager: true, motion: { inView: { value: true }, towards: { value: towards } } }}
        >
          <Feed tick={0} />
        </FeedPage>
      );
      const { rerender } = await render(app('heading'));
      await lay({ view: 500, content: 500, room: 0 });
      await fireEvent.press(screen.getByRole('button', { name: 'brittle' }));
      await fireEvent(screen.getByTestId('game-sheet'), 'layout', layout(300));
      // On its way the panel's whole height is left, never less than it covers.
      expect(await roomUnder()).toBe(300);

      y += 300;
      await rerender(app('settled'));
      // Measured once it rests, then the card moves.
      await roomUnder();
      expect(await roomUnder()).toBe(300 - 56);
      measure.mockRestore();
    });

    it('draws the card up to its content once answered, clear of the panel, so no option is covered', async () => {
      await render(<Feed tick={0} />);
      await lay({ view: 500, content: 500, room: 120 });
      await fireEvent.press(screen.getByRole('button', { name: 'brittle' }));
      await fireEvent(screen.getByTestId('game-sheet'), 'layout', layout(120));
      // 380 of content in its borders is all the card keeps.
      expect(await roomUnder()).toBe(500 + 3 + ROOM - 383);

      await fireEvent(screen.getByTestId('game-sheet'), 'layout', layout(300));
      expect(await roomUnder()).toBe(300);
    });

    it('stays stretched once the taller card fits them, so it never swings back', async () => {
      await renderTip(tip);
      await lay({ view: 500, content: 530, room: 0 });
      await lay({ view: 500 + ROOM, content: 500 + ROOM, room: 500 + ROOM - 530 });

      expect(await roomUnder()).toBe(0);
    });
  });

  it('marks a wrong pick with ✕ and the right option with ✓, and says which is right', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockReturnValue();
    announce.mockClear();
    await render(<Feed tick={0} />);
    await fireEvent.press(screen.getByRole('button', { name: 'brittle' }));

    const wrong = OPTIONS.findIndex((text) => text === 'brittle');
    expect(screen.getByTestId(`game-option-${String(wrong)}-wrong-mark`)).toBeOnTheScreen();
    expect(screen.getByText('brittle')).toHaveStyle({ textDecorationLine: 'line-through' });
    expect(screen.getByTestId(`game-option-${String(CORRECT)}-stamp`)).toBeOnTheScreen();
    expect(announce.mock.calls[0]?.[0]).toContain('candid');
    announce.mockRestore();
  });

  it('closes the answer panel on the system’s back gesture, as «Next» does', async () => {
    const listen = jest
      .spyOn(BackHandler, 'addEventListener')
      .mockReturnValue({ remove: jest.fn() });
    await render(<Feed tick={0} />);
    await fireEvent.press(screen.getByRole('button', { name: 'candid' }));
    expect(screen.getByTestId('game-sheet')).toBeOnTheScreen();

    const back = listen.mock.calls.at(-1)?.[1] as (() => boolean) | undefined;
    await act(() => {
      back?.();
    });
    expect(screen.queryByTestId('game-sheet')).toBeNull();
    listen.mockRestore();
  });

  it('reads the gap of an Example aloud as a gap, not as a highlight', async () => {
    const prompt = 'She gave a … account of the evening.';
    const gap = { start: 11, end: 12 };
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <GestureHandlerRootView>
          <HapticsProvider haptics={haptics}>
            <QuickQuestionRound
              title="Quick question"
              round={{ ...askedOf(tip), prompt, highlight: gap, gap, nonStandardForm: undefined }}
              label="Fill the gap"
              answer={undefined}
              onAnswer={jest.fn()}
            />
          </HapticsProvider>
        </GestureHandlerRootView>
      </EditionProvider>,
    );

    expect(screen.getByLabelText(/She gave a gap account of the evening\./)).toBeOnTheScreen();
  });

  it('asks a Tip its own question under the Tip’s label, not the mode’s', async () => {
    await renderTip(tip);

    expect(screen.getByText(strings.game.round.tip.label)).toBeOnTheScreen();
    expect(screen.queryByText('Definition')).not.toBeOnTheScreen();
    expect(screen.getByText(tip.gameQuestion.prompt)).toBeOnTheScreen();
  });

  it('shows one label, the Tip’s, and VoiceOver reads it first in the heading, then the title', async () => {
    await renderTip(tip);

    expect(screen.getAllByText(strings.game.round.tip.label)).toHaveLength(1);
    expect(screen.queryByText('Quick question')).not.toBeOnTheScreen();
    expect(
      screen.getByRole('header', { name: `${strings.game.round.tip.label}. Quick question` }),
    ).toBeOnTheScreen();
  });

  it('keeps the right option’s own view as it is answered, so VoiceOver keeps its place', async () => {
    await render(<Feed tick={0} />);
    const before = screen.getByTestId(`game-option-${String(CORRECT)}`);
    await fireEvent.press(before);
    expect(screen.getByTestId(`game-option-${String(CORRECT)}`)).toBe(before);
  });

  it('sets a long question, such as a Definition, in the text face at full size, never shrunk', async () => {
    await renderTip(tip);

    const text = typeStyle('quickQuestionPrompt', coreTokens);
    const drawn = screen.getByText(tip.gameQuestion.prompt);
    expect(drawn).toHaveStyle({ fontSize: text.fontSize, fontFamily: text.fontFamily });
    expect(drawn).not.toHaveProp('adjustsFontSizeToFit', true);
  });

  it('sets one-word options in the text face, as heavy as options of several words', async () => {
    await renderTip(tip);

    const option = typeStyle('roundOptionSentence', coreTokens);
    OPTIONS.forEach((text, place) => {
      expect(
        within(screen.getByTestId(`game-option-${String(place)}`)).getByText(text),
      ).toHaveStyle({ fontFamily: option.fontFamily, fontWeight: option.fontWeight });
    });
  });

  it('names the non-standard form a Tip replaces under its question', async () => {
    await renderTip({ ...tip, nonStandardForm: 'frank' });

    const instead = fill(strings.game.round.prompts.instead, { wrong: 'frank' });
    expect(screen.getByTestId('game-instead')).toHaveTextContent(instead);
    expect(String(screen.getByTestId('game-prompt').props['accessibilityLabel'])).toContain(
      instead,
    );
  });

  it('ends the «instead» line with a stop before the Definition VoiceOver reads', async () => {
    const plainInstead = {
      ...strings,
      game: {
        ...strings.game,
        round: {
          ...strings.game.round,
          prompts: { ...strings.game.round.prompts, instead: 'not {wrong}' },
        },
      },
    };
    await renderTip(
      { ...tip, nonStandardForm: 'frank' },
      { definition: 'Open and honest.', given: plainInstead },
    );

    expect(String(screen.getByTestId('game-prompt').props['accessibilityLabel'])).toContain(
      `${tip.gameQuestion.prompt} not frank. Open and honest.`,
    );
  });

  it('announces an answer once though the Feed draws the card again while its sheet is open', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockReturnValue();
    announce.mockClear();
    const view = await render(<Feed tick={0} />);
    await fireEvent.press(screen.getByRole('button', { name: 'candid' }));
    await view.rerender(<Feed tick={1} />);
    await view.rerender(<Feed tick={2} />);

    expect(announce.mock.calls.filter(([said]) => said.startsWith('Spot on!'))).toHaveLength(1);
    announce.mockRestore();
  });

  it.each([
    ['candid', success, warning],
    ['brittle', warning, success],
  ])(
    'plays the haptic of the answer to «%s» as the Core judged it, once',
    async (option, played, silent) => {
      played.mockClear();
      silent.mockClear();
      const view = await render(<Feed tick={0} />);
      await fireEvent.press(screen.getByRole('button', { name: option }));
      await view.rerender(<Feed tick={1} />);

      expect(played).toHaveBeenCalledTimes(1);
      expect(silent).not.toHaveBeenCalled();
    },
  );

  it('plays no haptic for an answer the card was drawn with, from an earlier visit', async () => {
    success.mockClear();
    warning.mockClear();
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <GestureHandlerRootView>
          <HapticsProvider haptics={haptics}>
            <QuickQuestionRound
              title="Quick question"
              round={askedOf(tip)}
              label="Definition"
              answer={judged(CORRECT)}
              onAnswer={jest.fn()}
            />
          </HapticsProvider>
        </GestureHandlerRootView>
      </EditionProvider>,
    );

    expect(success).not.toHaveBeenCalled();
    expect(screen.queryByTestId('game-answer-card-title')).not.toBeOnTheScreen();
  });

  it('shows no «instead» line for a Tip with no non-standard form', async () => {
    await renderTip(tip);

    expect(screen.queryByTestId('game-instead')).not.toBeOnTheScreen();
  });

  it('reads the heading once when the label is the Quick Question’s own title', async () => {
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <GestureHandlerRootView>
          <HapticsProvider haptics={haptics}>
            <QuickQuestionRound
              title="Quick question"
              round={{ ...askedOf(tip), prompt: 'candid', labelKind: 'meaning' }}
              label="Quick question"
              answer={undefined}
              onAnswer={jest.fn()}
            />
          </HapticsProvider>
        </GestureHandlerRootView>
      </EditionProvider>,
    );

    expect(screen.getByRole('header', { name: 'Quick question' })).toBeOnTheScreen();
  });
});

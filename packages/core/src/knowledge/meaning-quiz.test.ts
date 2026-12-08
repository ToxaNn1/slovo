import { describe, expect, it } from 'vitest';

import { seededRandom, testComparison, word } from '../test-support';
import { meaningQuiz } from './meaning-quiz';

/** Seeds far apart, so their first draws differ. */
const SEEDS = Array.from({ length: 12 }, (_, index) => 1 + index * 104_729);

const quizzes = (asked: ReturnType<typeof word>, others: readonly ReturnType<typeof word>[]) =>
  SEEDS.map((seed) => meaningQuiz(asked, others, seededRandom(seed), testComparison)?.quiz);

describe('the Distractors of a meaning quiz', () => {
  const asked = word('w_hand', { gender: 'feminine' });

  it('never are the meanings of another part of speech', () => {
    const others = [
      word('w_rose', { gender: 'feminine' }),
      word('w_run', { partOfSpeech: 'verb' }),
      word('w_red', { partOfSpeech: 'adjective' }),
    ];

    expect(quizzes(asked, others)).toEqual(SEEDS.map(() => undefined));
  });

  it("are the meanings of nouns of the asked Word's gender first", () => {
    const others = [
      word('w_band', { gender: 'masculine' }),
      word('w_land', { gender: 'neuter' }),
      word('w_rose', { gender: 'feminine' }),
      word('w_sea', { gender: 'feminine' }),
    ];

    for (const quiz of quizzes(asked, others))
      expect(new Set(quiz?.meanings)).toEqual(
        new Set(['The meaning of hand.', 'The meaning of rose.', 'The meaning of sea.']),
      );
  });
});

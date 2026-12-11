import { describe, expect, it } from 'vitest';

import type { Idiom, Word } from '@slovo/contracts';

import type { AskableEntry } from '../entries/entries';
import { meaningQuiz } from '../knowledge/meaning-quiz';
import { idiom, seededRandom, testComparison, testEdition, word } from '../test-support';
import type { RoundContent } from './game-mode';
import { guessWord } from './guess-word';
import { idiomMeaningMode } from './idiom-meaning-mode';
import { wordMeaningRound } from './word-meaning';

// A Word's or an Idiom's Distractor pool (ADR 0232): the games draw from it first.

/** Seeds far apart, so their first draws differ. */
const SEEDS = Array.from({ length: 24 }, (_, index) => 1 + index * 104_729);

const noun = (lemma: string, overrides: Partial<Word> = {}) =>
  word(`w_${lemma}`, {
    lemma,
    gender: 'feminine',
    primaryDefinition: `Що зветься «${lemma}», коротко й ясно.`,
    ...overrides,
  });

/** Words that `distractorOrder` would rank first: the answer's gender and ending. */
const near = ['бура', 'гура', 'дура', 'жура', 'кура', 'мура'].map((lemma) => noun(lemma));
/** The pool's Words, of another gender and ending, which the order would rank behind. */
const pooled = ['вітер', 'пісок', 'обрій', 'камінь', 'місяць', 'простір', 'туман', 'ліс'].map(
  (lemma) => noun(lemma, { gender: 'masculine' }),
);
const ids = (words: readonly { id: string }[]) => words.map(({ id }) => id);

function pickOf(content: RoundContent | undefined): RoundContent & { form: 'pick' } {
  if (content?.form !== 'pick') throw new Error(`No pick Round but ${String(content?.form)}`);
  return content;
}

/** The ids of the Distractors a Round offers, one list per seed. */
const distractorsOf = (content: RoundContent | undefined, answerId: string) =>
  pickOf(content).keys.filter((key) => key !== answerId);

const guessWordRounds = (answer: AskableEntry, eligible: readonly AskableEntry[]) =>
  SEEDS.map((seed) =>
    guessWord.buildRound({
      answer,
      eligible,
      next: [],
      weakNext: new Set(),
      upTo: 1,
      round: 1,
      random: seededRandom(seed),
      edition: testEdition(),
      comparison: testComparison,
    }),
  );

const wordMeaningRounds = (answer: Word, eligible: readonly Word[]) =>
  SEEDS.map((seed) =>
    wordMeaningRound({ answer, eligible, random: seededRandom(seed), comparison: testComparison }),
  );

const quizzes = (answer: Word, others: readonly Word[]) =>
  SEEDS.map((seed) => meaningQuiz(answer, others, seededRandom(seed), testComparison));

const idiomRounds = (answer: Idiom, eligible: readonly AskableEntry[]) =>
  SEEDS.map((seed) =>
    idiomMeaningMode.buildRound({
      answer,
      eligible,
      next: [],
      weakNext: new Set(),
      upTo: 1,
      round: 1,
      random: seededRandom(seed),
      edition: testEdition(),
      comparison: testComparison,
    }),
  );

describe('a Word with a Distractor pool', () => {
  const answer = noun('фура', { distractorIds: ids(pooled) });
  const eligible = [answer, ...near, ...pooled];

  it('is asked in «Вгадай слово» with three of its pool, drawn at random', () => {
    const drawn = guessWordRounds(answer, eligible).map((round) => distractorsOf(round, answer.id));

    for (const distractors of drawn) {
      expect(distractors).toHaveLength(3);
      expect(ids(pooled)).toEqual(expect.arrayContaining(distractors));
    }
    expect(new Set(drawn.flat()).size).toBeGreaterThan(3);
  });

  it('is asked in Word Meaning with three of its pool, drawn at random', () => {
    const drawn = wordMeaningRounds(answer, eligible).map((round) =>
      distractorsOf(round, answer.id),
    );

    for (const distractors of drawn)
      expect(ids(pooled)).toEqual(expect.arrayContaining(distractors));
    expect(new Set(drawn.flat()).size).toBeGreaterThan(3);
  });

  it('is asked in the meaning quiz with two of its pool, drawn at random', () => {
    const drawn = quizzes(answer, [...near, ...pooled]).map((quiz) =>
      (quiz?.keys ?? []).filter((key) => key !== answer.id),
    );

    for (const distractors of drawn) {
      expect(distractors).toHaveLength(2);
      expect(ids(pooled)).toEqual(expect.arrayContaining(distractors));
    }
    expect(new Set(drawn.flat()).size).toBeGreaterThan(2);
  });

  it('drops a Retired or missing id and fills the Round from the order when fewer than three are left', () => {
    const [first, second] = pooled;
    if (first === undefined || second === undefined) throw new Error('No pool');
    const retired = noun('сокира', { gender: 'masculine', retired: true });
    const thin = noun('фура', {
      distractorIds: [first.id, second.id, retired.id, 'w_gone1', 'w_gone2', 'w_gone3'],
    });

    for (const round of guessWordRounds(thin, [thin, ...near, first, second, retired])) {
      const distractors = distractorsOf(round, thin.id);
      expect(distractors).toEqual(expect.arrayContaining([first.id, second.id]));
      expect(distractors).not.toContain(retired.id);
      expect(ids(near)).toEqual(
        expect.arrayContaining(distractors.filter((id) => ![first.id, second.id].includes(id))),
      );
    }
  });

  it('never offers a pool Word that fits where the answer stands, as the order never does', () => {
    const [same, ...rest] = pooled;
    if (same === undefined) throw new Error('No pool');
    const synonym = { ...same, primaryDefinition: answer.primaryDefinition };

    for (const round of guessWordRounds(answer, [answer, ...near, synonym, ...rest]))
      expect(distractorsOf(round, answer.id)).not.toContain(synonym.id);
    for (const round of wordMeaningRounds(answer, [answer, ...near, synonym, ...rest]))
      expect(distractorsOf(round, answer.id)).not.toContain(synonym.id);
  });

  it('never offers a pool Word of another part of speech, which its form would give away', () => {
    const verb = noun('бігати', { partOfSpeech: 'verb', aspect: 'imperfective' });
    const mixed = noun('фура', { distractorIds: [verb.id, ...ids(pooled)] });
    const all = [mixed, ...near, ...pooled, verb];

    for (const round of guessWordRounds(mixed, all))
      expect(distractorsOf(round, mixed.id)).not.toContain(verb.id);
    for (const round of wordMeaningRounds(mixed, all))
      expect(distractorsOf(round, mixed.id)).not.toContain(verb.id);
    for (const quiz of quizzes(mixed, all.slice(1))) expect(quiz?.keys).not.toContain(verb.id);
  });

  it('is asked as before when none of its pool is left', () => {
    const gone = {
      ...answer,
      distractorIds: ['w_gone1', 'w_gone2', 'w_gone3', 'w_gone4', 'w_gone5', 'w_gone6'],
    };
    const { distractorIds: _pool, ...plain } = answer;

    expect(guessWordRounds(gone, [gone, ...near])).toEqual(
      guessWordRounds(plain, [plain, ...near]),
    );
    expect(wordMeaningRounds(gone, [gone, ...near])).toEqual(
      wordMeaningRounds(plain, [plain, ...near]),
    );
    expect(quizzes(gone, near)).toEqual(quizzes(plain, near));
  });
});

describe('an Idiom with a Distractor pool', () => {
  const meaning = (id: string) => `Значення ${id.slice(2)}, сказане одним реченням.`;
  const others = Array.from({ length: 12 }, (_, index) => {
    const id = `i_other${String(index + 1)}`;
    return idiom(id, { primaryDefinition: meaning(id) });
  });
  const pool = others.slice(4, 10);
  const answer = idiom('i_asked', {
    primaryDefinition: meaning('i_asked'),
    distractorIds: ids(pool),
  });
  const eligible = [answer, ...others];

  it('is asked in Idiom Meaning with three of its pool, drawn at random', () => {
    const drawn = idiomRounds(answer, eligible).map((round) => distractorsOf(round, answer.id));

    for (const distractors of drawn) {
      expect(distractors).toHaveLength(3);
      expect(ids(pool)).toEqual(expect.arrayContaining(distractors));
    }
    expect(new Set(drawn.flat()).size).toBeGreaterThan(3);
  });

  it('is asked as before when none of its pool is left', () => {
    const gone = {
      ...answer,
      distractorIds: ['i_gone1', 'i_gone2', 'i_gone3', 'i_gone4', 'i_gone5', 'i_gone6'],
    };
    const { distractorIds: _pool, ...plain } = answer;

    expect(idiomRounds(gone, [gone, ...others])).toEqual(idiomRounds(plain, [plain, ...others]));
  });
});

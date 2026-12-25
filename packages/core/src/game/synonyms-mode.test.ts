import { describe, expect, it } from 'vitest';

import type { SynonymRow, Word } from '@slovo/contracts';

import type { AskableEntry } from '../entries/entries';
import { STRESS_MARK } from '../entries/stress';
import { seededRandom, synonymRow, testComparison, testEdition, word } from '../test-support';
import type { RoundContent } from './game-mode';
import { synonymsMode } from './synonyms-mode';

/** Seeds far apart, so their first draws differ. */
const SEEDS = Array.from({ length: 12 }, (_, index) => 1 + index * 104_729);

const noun = (lemma: string, overrides: Partial<Word> = {}) =>
  word(`w_${lemma}`, { lemma, stress: [1], ...overrides });

type Pick = Extract<RoundContent, { readonly form: 'pick' }>;

/** The pick Round «Синоніми» builds about the answer, one per seed. */
function roundsOf(answer: AskableEntry, others: readonly AskableEntry[]): (Pick | undefined)[] {
  return SEEDS.map((seed) => {
    const round = synonymsMode.buildRound({
      answer,
      eligible: [answer, ...others],
      next: [],
      weakNext: new Set(),
      upTo: 1,
      round: 1,
      random: seededRandom(seed),
      edition: testEdition(),
      comparison: testComparison,
    });
    if (round !== undefined && round.form !== 'pick') throw new Error('Not a pick');
    return round;
  });
}

function built(answer: AskableEntry, others: readonly AskableEntry[]): Pick[] {
  return roundsOf(answer, others).map((round) => {
    if (round === undefined) throw new Error('No Round');
    return round;
  });
}

const texts = (round: Pick) => round.options.map(({ text }) => text);
const rightOf = (round: Pick) => round.options[round.correct]?.text;

const fillers = ['вирій', 'оброк', 'ослін', 'бекеш', 'кожух', 'жупан', 'свитка'].map((lemma) =>
  noun(lemma),
);

describe('«Синоніми», the Word → synonym mode', () => {
  it('is its own mode of the meaning group, on by its own Feature Switch, with 15 Rounds and 3 Lives', () => {
    expect(synonymsMode.id).toBe('synonyms');
    expect(synonymsMode.group).toBe('meaning');
    expect(synonymsMode.lives).toBeUndefined();
    expect(synonymsMode.roundLimit).toBeUndefined();
    expect(synonymsMode.isOn(testEdition({ isFeatureEnabled: (f) => f !== 'gameSynonyms' }))).toBe(
      false,
    );
    expect(synonymsMode.isOn(testEdition())).toBe(true);
  });

  it('asks a Word by its Lemma, the right option one of its one-word synonyms', () => {
    const answer = noun('кабиця', { synonyms: ['вогнище', 'багаття', 'відкрите вогнище'] });

    for (const round of built(answer, fillers)) {
      expect(round.prompt).toBe(`ка${STRESS_MARK}биця`);
      expect(round.labelKind).toBe('synonymRow');
      expect(['вогнище', 'багаття']).toContain(rightOf(round));
      expect(round.keys[round.correct]).toBe(answer.id);
      expect(round.options).toHaveLength(4);
    }
  });

  it('never asks a Word whose synonyms are all of several words', () => {
    const answer = noun('кошт', { synonyms: ['власний кошт'] });

    expect(synonymsMode.asks?.(answer, testEdition())).toBe(false);
    expect(roundsOf(answer, fillers).every((round) => round === undefined)).toBe(true);
  });

  it('never offers as right a synonym that shares the asked Word’s root (обаполок, обапіл)', () => {
    const answer = noun('обаполок', { synonyms: ['обапіл', 'горбиль'] });

    for (const round of built(answer, fillers)) expect(rightOf(round)).toBe('горбиль');
    expect(
      roundsOf(noun('обаполок', { synonyms: ['обапіл'] }), fillers).every((r) => r === undefined),
    ).toBe(true);
  });

  it('never offers a Distractor that is a synonym of the Word or of the right option', () => {
    const answer = noun('обаполок', { synonyms: ['горбиль'] });
    const others = [
      ...fillers,
      noun('горбиль', { synonyms: ['плаха'] }),
      noun('плаха'),
      noun('кругляк', { synonyms: ['обаполок'] }),
      noun('колода', { synonyms: ['горбиль'] }),
    ];

    for (const round of built(answer, others))
      for (const text of texts(round))
        expect(['обаполок', 'плаха', 'кругляк', 'колода']).not.toContain(text);
  });

  it('never offers a Word that a Synonym Row puts beside the asked Word or the right option', () => {
    const answer = noun('обаполок', { synonyms: ['горбиль'] });
    const row = synonymRow('s_дошка', {
      dominant: { text: 'горбиль', stress: [1] },
      members: [{ text: 'колода', stress: [1] }],
    });

    for (const round of built(answer, [...fillers, noun('колода'), row]))
      expect(texts(round)).not.toContain('колода');
  });

  it('offers Distractors of the asked Word’s part of speech only, its Distractor pool first', () => {
    const answer = noun('кабиця', {
      synonyms: ['вогнище'],
      distractorIds: ['w_ослін', 'w_бекеш', 'w_жупан'],
    });
    const verbs = ['палити', 'горіти', 'тліти'].map((lemma) =>
      word(`w_${lemma}`, { lemma, partOfSpeech: 'verb' }),
    );

    for (const round of built(answer, [...fillers, ...verbs])) {
      const distractors = texts(round).filter((_, place) => place !== round.correct);
      expect(distractors.sort()).toEqual(['бекеш', 'жупан', 'ослін']);
    }
  });

  it('ranks Distractors by the form of the right option, so it is never the odd one out', () => {
    const answer = noun('дівич', { gender: 'masculine', synonyms: ['незайманка'] });
    const likeTheWord = ['стряпчич', 'панич', 'москвич'].map((lemma) =>
      noun(lemma, { gender: 'masculine' }),
    );
    const likeTheRightOption = ['сіриця', 'бурулька', 'корсетка', 'лавиця', 'гуцулка'].map(
      (lemma) => noun(lemma, { gender: 'feminine' }),
    );
    const right = noun('незайманка', { gender: 'feminine' });

    for (const others of [
      [...likeTheWord, ...likeTheRightOption],
      [...likeTheWord, ...likeTheRightOption, right],
    ])
      for (const round of built(answer, others)) {
        const distractors = texts(round).filter((_, place) => place !== round.correct);
        expect(distractors.sort()).toEqual(['бурулька', 'гуцулка', 'корсетка']);
      }
  });

  it('fills up past the Distractor pool when its three would leave the right option the odd one out', () => {
    const pool = ['стряпчич', 'панич', 'москвич'].map((lemma) =>
      noun(lemma, { gender: 'masculine' }),
    );
    const answer = noun('дівич', {
      gender: 'masculine',
      synonyms: ['незайманка'],
      distractorIds: pool.map(({ id }) => id),
    });
    const others = [...pool, noun('корсетка', { gender: 'feminine' })];

    for (const round of built(answer, others)) expect(texts(round)).toContain('корсетка');
  });

  it('shows no Stress mark on any option, nor names a stressed vowel', () => {
    const answer = noun('кабиця', { synonyms: ['вогнище'] });

    for (const round of built(answer, fillers))
      for (const option of round.options) {
        expect(option.text).not.toContain(STRESS_MARK);
        expect(option.stressedVowels).toEqual([]);
      }
  });

  it('asks Synonym Rows too, their options with no Stress mark', () => {
    const rows: SynonymRow[] = ['a', 'b', 'c', 'd', 'e'].map((letter) =>
      synonymRow(`s_${letter}`, {
        dominant: { text: `dom${letter}`, stress: [1] },
        members: [1, 2].map((n) => ({ text: `mem${letter}${String(n)}`, stress: [1] })),
      }),
    );
    const [answer, ...others] = rows;
    if (answer === undefined) throw new Error('No row');

    expect(synonymsMode.alsoAsks).toEqual(['synonymRow']);
    for (const round of built(answer, others)) {
      expect(round.labelKind).toBe('synonymRow');
      expect(['mema1', 'mema2']).toContain(rightOf(round));
      for (const option of round.options) {
        expect(option.text).not.toContain(STRESS_MARK);
        expect(option.stressedVowels).toEqual([]);
      }
    }
  });
});

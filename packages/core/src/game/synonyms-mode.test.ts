import { describe, expect, it } from 'vitest';

import type { SynonymRow, Word } from '@slovo/contracts';

import type { AskableEntry } from '../entries/entries';
import { STRESS_MARK } from '../entries/stress';
import { seededRandom, synonymRow, testComparison, testEdition, word } from '../test-support';
import { createTextComparison } from '../text/text-comparison';
import type { RoundContent } from './game-mode';
import { synonymsMode } from './synonyms-mode';

/** Seeds far apart, so their first draws differ. */
const SEEDS = Array.from({ length: 12 }, (_, index) => 1 + index * 104_729);

const noun = (lemma: string, overrides: Partial<Word> = {}) =>
  word(`w_${lemma}`, { lemma, stress: [1], ...overrides });

type Pick = Extract<RoundContent, { readonly form: 'pick' }>;

interface Beside {
  /** The live Entries the reader's choices leave out. */
  readonly leftOut?: readonly AskableEntry[];
  readonly comparison?: typeof testComparison;
}

/** The pick Round «Синоніми» builds about the answer, one per seed. */
function roundsOf(
  answer: AskableEntry,
  others: readonly AskableEntry[],
  { leftOut = [], comparison = testComparison }: Beside = {},
): (Pick | undefined)[] {
  return SEEDS.map((seed) => {
    const round = synonymsMode.buildRound({
      answer,
      eligible: [answer, ...others],
      live: [[answer, ...others, ...leftOut]],
      next: [],
      weakNext: new Set(),
      upTo: 1,
      round: 1,
      random: seededRandom(seed),
      edition: testEdition(),
      comparison,
    });
    if (round !== undefined && round.form !== 'pick') throw new Error('Not a pick');
    return round;
  });
}

function built(answer: AskableEntry, others: readonly AskableEntry[], beside?: Beside): Pick[] {
  return roundsOf(answer, others, beside).map((round) => {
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

  it('never offers a synonym only an Entry out of the Mix tells of', () => {
    const answer = noun('обаполок', { synonyms: ['горбиль'] });
    const row = synonymRow('s_дошка', {
      dominant: { text: 'горбиль', stress: [1] },
      members: [{ text: 'колода', stress: [1] }],
    });
    const right = noun('горбиль', { synonyms: ['плаха'] });

    for (const round of built(answer, [...fillers, noun('колода'), noun('плаха')], {
      leftOut: [row, right],
    }))
      for (const text of texts(round)) expect(['колода', 'плаха']).not.toContain(text);
  });

  it('never offers a synonym of a homonym of the asked Word', () => {
    const answer = noun('коса', { synonyms: ['заплітка'] });
    const homonym = noun('коса', { id: 'w_коса_2', synonyms: ['обміль'] });

    for (const round of built(answer, [...fillers, noun('обміль')], { leftOut: [homonym] }))
      expect(texts(round)).not.toContain('обміль');
  });

  it('never offers as right a synonym the content has as another part of speech, nor a name', () => {
    const answer = noun('ремісник', { synonyms: ['майстровий', 'Майстер', 'кустар'] });
    const adjective = word('w_майстровий', { lemma: 'майстровий', partOfSpeech: 'adjective' });

    for (const round of built(answer, [...fillers, adjective]))
      expect(rightOf(round)).toBe('кустар');
  });

  it('puts another reflexive verb beside a short reflexive right option (знатися, боятися)', () => {
    const verb = (lemma: string, overrides: Partial<Word> = {}) =>
      word(`w_${lemma}`, { lemma, partOfSpeech: 'verb', ...overrides });
    const pool = ['докучати', 'суперничати', 'потурати'].map((lemma) => verb(lemma));
    const answer = verb('товаришувати', {
      synonyms: ['знатися'],
      distractorIds: pool.map(({ id }) => id),
    });
    const comparison = createTextComparison(
      testEdition({ languageTraits: { reflexiveEndings: ['ся', 'сь'] } }),
    );

    for (const round of built(answer, [...pool, verb('боятися')], { comparison }))
      expect(texts(round)).toContain('боятися');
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

  it('fills up past a Distractor pool of another gender, whatever letters it ends in', () => {
    const pool = ['барліг', 'бурелом', 'підлісок'].map((lemma) =>
      noun(lemma, { gender: 'masculine' }),
    );
    const answer = noun('праліс', {
      gender: 'masculine',
      synonyms: ['пуща'],
      distractorIds: pool.map(({ id }) => id),
    });
    const feminine = ['криниця', 'свитка'].map((lemma) => noun(lemma, { gender: 'feminine' }));
    const others = [...pool, ...feminine];

    // The right option in the content, and outside it, its gender read by its ending.
    for (const each of [others, [...others, noun('пуща', { gender: 'feminine' })]])
      for (const round of built(answer, each))
        expect(texts(round).some((text) => ['криниця', 'свитка'].includes(text))).toBe(true);
  });

  it('puts a plural-only noun beside a plural right option outside the content', () => {
    const pool = ['гладущик', 'макорженик', 'ослін'].map((lemma) =>
      noun(lemma, { gender: 'masculine' }),
    );
    const answer = noun('каймак', {
      gender: 'masculine',
      synonyms: ['вершки'],
      distractorIds: pool.map(({ id }) => id),
    });

    for (const round of built(answer, [
      ...pool,
      noun('ласощі', { gender: 'plural-only' }),
      noun('личаки', { gender: 'plural-only' }),
    ]))
      expect(texts(round).some((text) => ['ласощі', 'личаки'].includes(text))).toBe(true);
  });

  it('shows no Stress mark on any option, nor names a stressed vowel', () => {
    const answer = noun('кабиця', { synonyms: ['вогнище'] });

    for (const round of built(answer, fillers))
      for (const option of round.options) {
        expect(option.text).not.toContain(STRESS_MARK);
        expect(option.stressedVowels).toEqual([]);
      }
  });

  it('offers of a Synonym Row no member of the dominant’s root, nor one of several words', () => {
    const row = (dominant: string, members: string[]) =>
      synonymRow(`s_${dominant}`, {
        dominant: { text: dominant, stress: [1] },
        members: members.map((text) => ({ text, stress: [1] })),
      });
    const others = [
      row('вирій', ['південь', 'теплі краї']),
      row('оброк', ['данина', 'оплата праці']),
      row('ослін', ['лавка', 'довга лава']),
      row('бекеш', ['кожух', 'теплий одяг']),
    ];

    for (const round of built(row('допомога', ['запомога', 'підмога сил', 'поміч']), others)) {
      expect(rightOf(round)).toBe('поміч');
      for (const text of texts(round)) expect(text).not.toMatch(/\s/);
    }
  });

  it('ranks a Synonym Row by a member it can still offer, not by one the answer holds', () => {
    const row = (dominant: string, members: string[]) =>
      synonymRow(`s_${dominant}`, {
        dominant: { text: dominant, stress: [1] },
        members: members.map((text) => ({ text, stress: [1] })),
      });
    const others = [
      row('ослін', ['лавиця']),
      row('шапка', ['кучмиця']),
      row('сукня', ['спідниця']),
      row('комора', ['світлиця']),
      // Its best ending is the answer's own member, so only «дуб» is left of it.
      row('вогнище', ['кабиця', 'дуб']),
    ];

    for (const round of built(row('грубка', ['кабиця']), others)) {
      expect(rightOf(round)).toBe('кабиця');
      expect(texts(round)).not.toContain('дуб');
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

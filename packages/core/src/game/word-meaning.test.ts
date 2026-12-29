import { describe, expect, it } from 'vitest';

import type { Word } from '@slovo/contracts';

import { seededRandom, testComparison, word } from '../test-support';
import type { PlayedRound } from './game';
import { buildGameReview } from './game-review';
import { asksWordMeaning, wordMeaningRound } from './word-meaning';

/** Seeds far apart, so their first draws differ. */
const SEEDS = Array.from({ length: 12 }, (_, index) => 1 + index * 104_729);

const meaning = (lemma: string, primaryDefinition: string, overrides: Partial<Word> = {}) =>
  word(`w_${lemma}`, { lemma, primaryDefinition, ...overrides });

/** The Definitions a Round about the answer offers, one list per seed. */
const offered = (answer: Word, others: readonly Word[]) =>
  SEEDS.map((seed) => {
    const round = wordMeaningRound({
      answer,
      eligible: [answer, ...others],
      random: seededRandom(seed),
      comparison: testComparison,
    });
    if (round === undefined) throw new Error('No Round');
    return round.options.map(({ text }) => text);
  });

const fillers = [
  meaning('вирій', 'Теплі краї, куди відлітають птахи.'),
  meaning('оброк', 'Плата панові продуктами чи грошима.'),
  meaning('ослін', 'Довга лава без спинки.'),
  meaning('бекеш', 'Довгий теплий верхній одяг.'),
];

describe('the Game Review of a Word Meaning Round', () => {
  it.each([true, false])('names the Word asked, not its Definition (right: %s)', (right) => {
    const answer = meaning('кобза', 'Струнний щипковий інструмент.');
    const round = wordMeaningRound({
      answer,
      eligible: [answer, ...fillers],
      random: seededRandom(1),
      comparison: testComparison,
    });
    if (round === undefined) throw new Error('No Round');
    const [row] = buildGameReview([
      { number: 1, entry: answer, right, answer: { right, sheet: round.sheet } } as PlayedRound,
    ]);
    expect(
      row?.word.text
        .normalize('NFD')
        .replace(/\u0301/g, '')
        .normalize('NFC'),
    ).toBe('кобза');
  });
});

describe('the Words the Word Meaning question asks (QA 10.12)', () => {
  it.each(['pronoun', 'particle', 'interjection', 'conjunction'] as const)(
    'never asks a %s',
    (partOfSpeech) => {
      expect(
        asksWordMeaning(meaning('дастьбі', 'Вигук побажання.', { partOfSpeech }), testComparison),
      ).toBe(false);
    },
  );

  it('never asks a Word whose Definition holds another form of its Lemma', () => {
    expect(asksWordMeaning(meaning('кобзар', 'Той, хто грає на кобзі.'), testComparison)).toBe(
      false,
    );
  });

  it('asks a noun whose Definition holds no word of its root', () => {
    expect(asksWordMeaning(meaning('кобзар', 'Мандрівний співець.'), testComparison)).toBe(true);
  });
});

describe('the Distractors of the Word Meaning question (QA 10.12)', () => {
  const answer = meaning('ойконім', 'Назва населеного пункту.');

  it('offer no Definition that reads as the right one while others are left', () => {
    const twin = meaning('топонім', 'Назва населених пунктів.');
    for (const texts of offered(answer, [twin, ...fillers]))
      expect(texts).not.toContain('Назва населених пунктів.');
  });

  it('offer no two Definitions that read as one while others are left', () => {
    const one = meaning('кобза', 'Струнний щипковий інструмент.');
    const other = meaning('бандура', 'Струнний щипковий інструмент, як ліра.');
    for (const texts of offered(answer, [one, other, ...fillers.slice(0, 2)]))
      expect(texts.filter((text) => text.startsWith('Струнний'))).toHaveLength(1);
  });

  it('offer no Definition of a Word that shares a root with the answer while others are left', () => {
    const kin = meaning('епонім', 'Особа, чиє імʼя дало назву місту.');
    for (const texts of offered(answer, [kin, ...fillers]))
      expect(texts).not.toContain(kin.primaryDefinition);
  });

  it('offer Definitions of a length like the right one’s while others are left', () => {
    const long = meaning(
      'шпиль',
      'Високе гостре завершення даху башти чи дзвіниці, що здіймається над містом.',
    );
    const short = [
      meaning('гать', 'Дорога через болото.'),
      meaning('вир', 'Глибоке місце в річці.'),
      meaning('лан', 'Велике поле.'),
    ];
    const longOthers = [
      meaning('вітряк', 'Млин, що його рушить вітер крилами, на пагорбі за селом над рікою.'),
      meaning('криниця', 'Глибока яма з водою, обкладена камінням або цямриною біля хати.'),
      meaning('перелаз', 'Місце в тину, де можна перелізти на сусідський город чи у двір.'),
    ];
    for (const texts of offered(long, [...short, ...longOthers]))
      for (const text of texts) expect(text.length).toBeGreaterThan(50);
  });
});

describe('the Word Meaning question over a pool of look-alikes', () => {
  it('still offers four options, promptly, when every other Word shares the answer’s root', () => {
    const answer = meaning('ойконім', 'Назва населеного пункту.');
    const kin = Array.from({ length: 3000 }, (_, index) =>
      meaning(`ойконім${String(index)}`, `Назва ойконіма номер ${String(index)}.`),
    );
    const started = Date.now();

    const round = wordMeaningRound({
      answer,
      eligible: [answer, ...kin],
      random: seededRandom(1),
      comparison: testComparison,
    });

    expect(round?.options).toHaveLength(4);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

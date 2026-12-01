import { describe, expect, it } from 'vitest';

import type { SynonymRow, Word } from '@slovo/contracts';

import type { AskableEntry } from '../entries/entries';
import { seededRandom, synonymRow, testComparison, testEdition, tip, word } from '../test-support';
import type { RoundContent } from './game-mode';
import { createTextComparison } from '../text/text-comparison';
import { distractorOrder, guessWord } from './guess-word';

/** Seeds far apart, so their first draws differ. */
const SEEDS = Array.from({ length: 12 }, (_, index) => 1 + index * 104_729);

/** The content «Вгадай слово» builds for the answer at the Round given. */
const roundFor = (
  answer: AskableEntry,
  eligible: readonly AskableEntry[],
  { round = 1, seed = 1 }: { round?: number; seed?: number } = {},
): RoundContent | undefined =>
  guessWord.buildRound({
    answer,
    eligible,
    next: [],
    weakNext: new Set(),
    upTo: 1,
    round,
    random: seededRandom(seed),
    edition: testEdition(),
    comparison: testComparison,
  });

function pickOf(content: RoundContent | undefined): RoundContent & { form: 'pick' } {
  if (content?.form !== 'pick') throw new Error(`No pick Round but ${String(content?.form)}`);
  return content;
}

const textsOf = (content: RoundContent | undefined) =>
  pickOf(content).options.map(({ text }) => text);

const fillers = ['вирій', 'оброк', 'ослін', 'бекеш'].map((lemma) => word(`w_${lemma}`));

describe('a Word Round of «Вгадай слово»', () => {
  const kobza = word('w_кобза', {
    examples: [{ text: 'Грала кобза, а кобзар мовчав.' }],
    primaryDefinition: 'A string instrument.',
  });
  const bandura = word('w_бандура', { primaryDefinition: 'A string instrument.' });
  const eligible = [kobza, bandura, ...fillers];

  it('puts a gap in an Example where the Lemma comes again only inside a longer word', () => {
    expect(roundFor(kobza, eligible, { round: 6 })).toMatchObject({
      form: 'pick',
      prompt: 'Грала …, а кобзар мовчав.',
      labelKind: 'gap',
    });
  });

  it.each([11, 12, 15])(
    'asks a Word whose Definition another shares by that Definition in Round %i, with no gap',
    (round) => {
      const content = pickOf(roundFor(kobza, eligible, { round }));

      expect(content.prompt).toBe('A string instrument.');
      expect(content.highlight).toBeUndefined();
    },
  );

  it("never offers a homonym's Lemma beside the answer's", () => {
    const braid = word('w_коса1', { lemma: 'коса', primaryDefinition: 'A braid.' });
    const scythe = word('w_коса2', { lemma: 'коса', primaryDefinition: 'A scythe.' });
    const shown = SEEDS.map((seed) =>
      textsOf(roundFor(braid, [braid, scythe, ...fillers.slice(0, 3)], { seed })),
    );

    for (const texts of shown) expect(new Set(texts).size).toBe(4);
  });
});

describe('the Word Distractors of «Вгадай слово»', () => {
  const comparison = createTextComparison(
    testEdition({ languageTraits: { reflexiveEndings: ['ся', 'сь'] } }),
  );
  const lemmasOf = (answer: Word, others: readonly Word[], seed: number) =>
    distractorOrder(answer, others, seededRandom(seed), comparison).map(({ lemma }) => lemma);

  it('never are of another part of speech', () => {
    const answer = word('w_walking');
    const verbs = ['talk', 'sing'].map((lemma) => word(`w_${lemma}`, { partOfSpeech: 'verb' }));

    for (const seed of SEEDS)
      expect(lemmasOf(answer, [...verbs, ...fillers], seed).sort()).toEqual(
        fillers.map(({ lemma }) => lemma).sort(),
      );
  });

  it('leave a Word Round unbuilt with fewer than three of its part of speech', () => {
    const answer = word('w_run', { partOfSpeech: 'verb' });
    const eligible = [
      answer,
      word('w_talk', { partOfSpeech: 'verb' }),
      word('w_sing', { partOfSpeech: 'verb' }),
      ...fillers,
    ];

    for (const seed of SEEDS) expect(roundFor(answer, eligible, { seed })).toBeUndefined();
  });

  it("are the nouns of the answer's gender first, though another ends more alike", () => {
    const answer = word('w_hand', { gender: 'feminine' });
    const feminine = ['rose', 'sea', 'tree'].map((lemma) =>
      word(`w_${lemma}`, { gender: 'feminine' }),
    );
    const masculine = word('w_band', { gender: 'masculine' });
    const pluralOnly = word('w_land', { gender: 'plural-only' });

    for (const seed of SEEDS)
      expect(
        lemmasOf(answer, [masculine, pluralOnly, ...feminine], seed)
          .slice(0, 3)
          .sort(),
      ).toEqual(['rose', 'sea', 'tree']);
  });

  it("are the verbs of the answer's aspect first, a verb of both aspects fitting either", () => {
    const answer = word('w_сказати', { partOfSpeech: 'verb', aspect: 'perfective' });
    const fitting = [
      word('w_змовчати', { partOfSpeech: 'verb', aspect: 'perfective' }),
      word('w_женити', { partOfSpeech: 'verb', aspect: 'both' }),
      word('w_зронити', { partOfSpeech: 'verb', aspect: 'perfective' }),
    ];
    // Each ends just like the answer, so only its aspect keeps it back.
    const imperfective = ['казати', 'вʼязати'].map((lemma) =>
      word(`w_${lemma}`, { partOfSpeech: 'verb', aspect: 'imperfective' }),
    );

    for (const seed of SEEDS)
      expect(
        lemmasOf(answer, [...imperfective, ...fitting], seed)
          .slice(0, 3)
          .sort(),
      ).toEqual(['женити', 'змовчати', 'зронити']);
  });

  it('are the verbs as reflexive as the answer first, by the endings of the Edition', () => {
    const verb = (lemma: string) =>
      word(`w_${lemma}`, { partOfSpeech: 'verb', aspect: 'imperfective' });
    const reflexive = ['сміятися', 'журитись', 'битися'].map(verb);
    const plain = ['стояти', 'летіти'].map(verb);

    for (const seed of SEEDS) {
      expect(
        lemmasOf(verb('боятися'), [...plain, ...reflexive], seed)
          .slice(0, 3)
          .sort(),
      ).toEqual(['битися', 'журитись', 'сміятися']);
      expect(
        lemmasOf(verb('сидіти'), [...reflexive, ...plain], seed)
          .slice(0, 2)
          .sort(),
      ).toEqual(['летіти', 'стояти']);
    }
  });

  it("are the nouns of the answer's number first, before its gender", () => {
    const answer = word('w_ножиці', { gender: 'plural-only' });
    const pitchfork = word('w_вила', { gender: 'plural-only' });
    const pluralOnly = [
      pitchfork,
      word('w_сани', { gender: 'plural-only' }),
      word('w_граблі', { gender: 'plural-only' }),
    ];
    const singular = word('w_вулиці', { gender: 'feminine' });
    const masculine = word('w_обруч', { gender: 'masculine' });

    for (const seed of SEEDS) {
      expect(
        lemmasOf(answer, [singular, ...pluralOnly], seed)
          .slice(0, 3)
          .sort(),
      ).toEqual(['вила', 'граблі', 'сани']);
      const order = lemmasOf(word('w_рука', { gender: 'feminine' }), [pitchfork, masculine], seed);
      expect(order).toEqual(['обруч', 'вила']);
    }
  });

  it("are the Words whose Lemma ends most like the answer's first", () => {
    const answer = word('w_laughing', { partOfSpeech: 'verb' });
    const others = ['walking', 'Sing', 'run', 'stop', 'going', 'rang'].map((lemma) =>
      word(`w_${lemma}`, { partOfSpeech: 'verb' }),
    );

    for (const seed of SEEDS) {
      const order = lemmasOf(answer, others, seed);
      expect(order.slice(0, 3).sort()).toEqual(['Sing', 'going', 'walking']);
      expect(order[3]).toBe('rang');
    }
  });
});

describe('a Synonym Row Round of «Вгадай слово»', () => {
  const rowOf = (id: string, members: readonly string[]): SynonymRow =>
    synonymRow(id, {
      dominant: { text: id.slice(2), stress: [0] },
      members: members.map((text) => ({ text, stress: [0] })),
    });
  const asked = rowOf('r_walk', ['stroll', 'stride', 'amble']);

  it('says it asks a Synonym Row', () => {
    const rows = [
      asked,
      rowOf('r_run', ['dash']),
      rowOf('r_eat', ['dine']),
      rowOf('r_say', ['tell']),
    ];

    expect(roundFor(asked, rows)).toMatchObject({ form: 'pick', labelKind: 'synonymRow' });
  });

  it('asks nothing when the other rows give fewer than three members the row lacks', () => {
    const rows = [
      asked,
      rowOf('r_go', ['stroll', 'amble']),
      rowOf('r_eat', ['dine']),
      rowOf('r_say', ['tell']),
    ];

    for (const seed of SEEDS) expect(roundFor(asked, rows, { seed })).toBeUndefined();
  });

  it('offers from each other row the member that ends most like the right one, the rows that fit best first', () => {
    const walking = rowOf('r_walk', ['strolling', 'striding']);
    const rows = [
      walking,
      rowOf('r_run', ['dash', 'running']),
      rowOf('r_eat', ['eating', 'dine']),
      rowOf('r_say', ['tell', 'saying']),
      rowOf('r_box', ['box', 'crate']),
    ];

    for (const seed of SEEDS)
      expect(
        textsOf(roundFor(walking, rows, { seed }))
          .map((text) => text.normalize('NFD').replace(/\p{M}/gu, ''))
          .filter((text) => !text.startsWith('str'))
          .sort(),
      ).toEqual(['eating', 'running', 'saying']);
  });

  it('never offers one text twice, though two other rows share it', () => {
    const rows = [
      asked,
      rowOf('r_run', ['dash']),
      rowOf('r_rush', ['dash']),
      rowOf('r_eat', ['dine']),
      rowOf('r_say', ['tell']),
    ];

    for (const seed of SEEDS)
      expect(new Set(textsOf(roundFor(asked, rows, { seed }))).size).toBe(4);
  });
});

describe('a Tip Round of «Вгадай слово»', () => {
  it('says it asks a Tip', () => {
    const asked = tip('t_time');

    expect(roundFor(asked, [asked])).toMatchObject({ form: 'pick', labelKind: 'tip' });
  });
});

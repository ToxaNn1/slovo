import { describe, expect, it } from 'vitest';

import type { Correction, CorrectionType, LanguageTraits, Word } from '@slovo/contracts';

import type { Random } from '../../ports';
import { seededRandom, testComparison, testEdition, word } from '../../test-support';
import { createTextComparison, type TextComparison } from '../../text/text-comparison';
import {
  byEnding,
  correctionOptions,
  distractorOrder,
  pickDistractors,
  pickOptions,
  PICKY_READS,
  type DistractorTraits,
} from './index';

/** An Edition's language as the Distractor fit reads it: its text comparison and its grammar signs. */
interface Language {
  readonly comparison: TextComparison;
  readonly traits: DistractorTraits;
}

const language = (
  languageTraits: Pick<LanguageTraits, 'sortLocale'> & DistractorTraits,
): Language => ({
  comparison: createTextComparison({ languageTraits, searchLetters: {} }),
  traits: languageTraits,
});

const testLanguage: Language = {
  comparison: testComparison,
  traits: testEdition().languageTraits,
};

/**
 * The options the Distractor fit offers for a Correction among the eligible
 * ones, the answer among them, as a pick shows them, and the right one.
 */
function fitRound({
  answer,
  eligible,
  random,
  comparison: { comparison, traits },
}: {
  readonly answer: Correction;
  readonly eligible: readonly Correction[];
  readonly random: Random;
  readonly comparison: Language;
  readonly [unused: string]: unknown;
}) {
  const picked = correctionOptions({
    answer,
    others: eligible.filter(({ id }) => id !== answer.id),
    random,
    comparison,
    traits,
  });
  if (picked === undefined) return undefined;
  const options = picked.options.map((text) => ({ text }));
  return {
    form: 'pick' as const,
    options,
    correct: picked.correct,
    sheet: { answer: { text: picked.options[picked.correct] ?? '' } },
  };
}

/** Seeds far apart, so their first draws differ. */
const SEEDS = Array.from({ length: 12 }, (_, index) => 1 + index * 104_729);

describe('the options of a pick', () => {
  const keyOf = (text: string) => text.toLowerCase();
  const optionsFor = (
    right: string,
    candidates: readonly string[],
    more: { taken?: readonly string[]; ruledOutBy?: (text: string) => string; count?: number } = {},
    seed = 1,
  ) => pickOptions(right, candidates, { keyOf, ...more }, seededRandom(seed));

  it.each([
    {
      case: 'takes the first three candidates',
      right: 'a',
      candidates: ['b', 'c', 'd', 'e'],
      expected: ['a', 'b', 'c', 'd'],
    },
    {
      case: 'skips a candidate alike the right one or one taken before it',
      right: 'a',
      candidates: ['A', 'b', 'B', 'c', 'd'],
      expected: ['a', 'b', 'c', 'd'],
    },
    {
      case: 'skips a key it is told is taken',
      right: 'a',
      candidates: ['b', 'c', 'd', 'e'],
      more: { taken: ['c'] },
      expected: ['a', 'b', 'd', 'e'],
    },
    {
      case: 'skips a candidate an option rules out',
      right: 'a',
      candidates: ['b', 'c', 'd', 'e'],
      more: { ruledOutBy: (text: string) => (text === 'c' ? 'b' : text === 'd' ? 'a' : '') },
      expected: undefined,
    },
    {
      case: 'takes as many Distractors as it is told',
      right: 'a',
      candidates: ['b', 'c', 'd'],
      more: { count: 2 },
      expected: ['a', 'b', 'c'],
    },
  ])('$case', ({ right, candidates, more, expected }) => {
    for (const seed of SEEDS) {
      const picked = optionsFor(right, candidates, more, seed);
      if (expected === undefined) {
        expect(picked).toBeUndefined();
        continue;
      }
      if (picked === undefined) throw new Error('No options');
      expect([...picked.options].sort()).toEqual(expected);
      expect(picked.options[picked.correct]).toBe(right);
    }
  });

  it('gives nothing with fewer than three Distractors', () => {
    expect(optionsFor('a', ['b', 'B', 'c'])).toBeUndefined();
  });

  it('shows the options in a random order', () => {
    const orders = SEEDS.map((seed) => optionsFor('a', ['b', 'c', 'd'], {}, seed)?.options.join());
    expect(new Set(orders).size).toBeGreaterThan(1);
  });
});

describe('the Distractors a pick keeps apart', () => {
  const offers = (...keys: string[]) => keys.map((key) => [{ key }]);

  it.each([
    [
      'невдачею',
      ['невдахою', 'ідею', 'інформацію', 'презентацію'],
      ['ідею', 'інформацію', 'презентацію'],
    ],
    ['cat', ['cats', 'cut', 'dog', 'bird', 'fish'], ['dog', 'bird', 'fish']],
    ['cat', ['cats', 'dog', 'bird'], ['dog', 'bird', 'cats']],
    ['walked', ['talker', 'cattle', 'acts'], ['talker', 'cattle', 'acts']],
  ])(
    'for %s takes one a few letters apart only when nothing else is left',
    (right, keys, expected) => {
      expect(
        pickDistractors(right, offers(...keys), { apart: true }).map(({ key }) => key),
      ).toEqual(expected);
    },
  );

  it('takes an offer it shuns beside the options only when nothing else is left', () => {
    const shunned = ({ key }: { key: string }, picked: readonly { key: string }[]) =>
      [key, ...picked.map((each) => each.key)].filter((each) => each.startsWith('x')).length > 1;
    expect(
      pickDistractors('a', offers('x1', 'x2', 'b', 'x3', 'c'), { shunned }).map(({ key }) => key),
    ).toEqual(['x1', 'b', 'c']);
    expect(
      pickDistractors('a', offers('x1', 'x2', 'b'), { shunned }).map(({ key }) => key),
    ).toEqual(['x1', 'b', 'x2']);
  });

  it('reads the groups once, though it goes over them twice', () => {
    let read = 0;
    function* groups() {
      for (const key of ['x1', 'x2', 'b']) {
        read += 1;
        yield [{ key }];
      }
    }
    const shunned = ({ key }: { key: string }, picked: readonly { key: string }[]) =>
      key.startsWith('x') && picked.some((each) => each.key.startsWith('x'));
    expect(pickDistractors('a', groups(), { shunned }).map(({ key }) => key)).toEqual([
      'x1',
      'b',
      'x2',
    ]);
    expect(read).toBe(3);
  });

  it('takes what it shuns when a small pool holds nothing else', () => {
    const shunned = () => true;
    expect(pickDistractors('cat', offers('cats', 'bats'), { apart: true, shunned })).toEqual([
      { key: 'cats' },
      { key: 'bats' },
    ]);
  });

  it('reads a bounded number of groups when it shuns every offer, however many there are', () => {
    let read = 0;
    /** An endless source of look-alikes; it stops the test rather than hang it. */
    function* endless() {
      for (;;) {
        read += 1;
        if (read > 100_000) throw new Error('The pick read on and on');
        yield [{ key: `cat${String(read)}` }];
      }
    }
    const picked = pickDistractors('cat', endless(), { apart: true, shunned: () => true });

    expect(picked.map(({ key }) => key)).toEqual(['cat1', 'cat2', 'cat3']);
    expect(read).toBeLessThanOrEqual(PICKY_READS);
  });

  it('takes the first free offer of each group, never two of one group', () => {
    const groups = [[{ key: 'a' }, { key: 'b' }], [{ key: 'b' }, { key: 'c' }], [{ key: 'd' }]];
    expect(pickDistractors('a', groups).map(({ key }) => key)).toEqual(['b', 'c', 'd']);
  });
});

describe('the items that end most like a text', () => {
  it.each([
    ['laughing', ['box', 'sag', 'walking', 'bang'], ['walking', 'bang', 'sag', 'box']],
    ['walked', ['boy', 'bad', 'talked', 'red'], ['talked', 'red', 'bad', 'boy']],
  ])('for %s come first, over their last three letters', (ending, items, expected) => {
    for (const seed of SEEDS)
      expect([...byEnding(items, ending, (item) => item, seededRandom(seed))]).toEqual(expected);
  });

  it('read letters of another case apart, so the caller passes both in lower case', () => {
    expect([...byEnding(['ING', 'ping'], 'sing', (item) => item, seededRandom(1))]).toEqual([
      'ping',
      'ING',
    ]);
  });

  it('come behind every item of a lower step, an item with no text last in its step', () => {
    const items = ['x:1:ing', 'y:0:', 'z:0:ong', 'w:1:', 'v:0:ing'];
    for (const seed of SEEDS) {
      const order = [
        ...byEnding(
          items,
          'sing',
          (item) => {
            const text = item.split(':')[2];
            return text === '' ? undefined : text;
          },
          seededRandom(seed),
          (item) => Number(item.split(':')[1]),
        ),
      ];
      expect(order).toEqual(['v:0:ing', 'z:0:ong', 'y:0:', 'x:1:ing', 'w:1:']);
    }
  });

  it('come in a random order within a tier, and none is dropped', () => {
    const items = ['bing', 'ring', 'king', 'wing'];
    const orders = SEEDS.map((seed) => [
      ...byEnding(items, 'sing', (item) => item, seededRandom(seed)),
    ]);
    for (const order of orders) expect([...order].sort()).toEqual([...items].sort());
    expect(new Set(orders.map((order) => order.join())).size).toBeGreaterThan(1);
  });
});

/** A random source that counts its draws. */
function countingRandom(seed: number): Random & { readonly draws: () => number } {
  const random = seededRandom(seed);
  let draws = 0;
  return {
    next: () => {
      draws += 1;
      return random.next();
    },
    draws: () => draws,
  };
}

/** The first `count` items of an order, drawn no further. */
function firstOf<T>(order: Iterable<T>, count: number): T[] {
  const first: T[] = [];
  if (count === 0) return first;
  for (const item of order) {
    first.push(item);
    if (first.length === count) break;
  }
  return first;
}

describe('an order of Distractors read only as far as a pick needs', () => {
  const far = Array.from({ length: 1000 }, (_, index) => `far${String(index)}x`);

  it('draws no randomness for the tiers behind the ones read', () => {
    for (const seed of SEEDS) {
      const random = countingRandom(seed);
      const near = ['bing', 'ring', 'king'];
      const first = firstOf(
        byEnding([...far, ...near], 'sing', (item) => item, random),
        3,
      );
      expect([...first].sort()).toEqual([...near].sort());
      expect(random.draws()).toBeLessThan(near.length);
    }
  });

  it('draws for a far tier only as many times as items are read from it', () => {
    for (const seed of SEEDS) {
      const random = countingRandom(seed);
      const first = firstOf(
        byEnding(far, 'sing', (item) => item, random),
        3,
      );
      expect(new Set(first).size).toBe(3);
      expect(random.draws()).toBeLessThanOrEqual(3);
    }
  });

  it('reads the Words of the nearest tier without shuffling the rest', () => {
    const comparison = createTextComparison(testEdition());
    const answer = word('w_hand', { gender: 'feminine' });
    const near = ['band', 'land', 'sand'].map((lemma) =>
      word(`w_${lemma}`, { gender: 'feminine' }),
    );
    const others = far.map((lemma) => word(`w_${lemma}`, { gender: 'masculine' }));
    for (const seed of SEEDS) {
      const random = countingRandom(seed);
      const first = firstOf(distractorOrder(answer, [...others, ...near], random, comparison), 3);
      expect(first.map(({ lemma }) => lemma).sort()).toEqual(['band', 'land', 'sand']);
      expect(random.draws()).toBeLessThan(near.length);
    }
  });
});

describe('the Words a caller says are unfit', () => {
  const comparison = createTextComparison(testEdition());
  const answer = word('w_hand', { gender: 'feminine' });
  const near = ['band', 'land', 'sand', 'wand'].map((lemma) =>
    word(`w_${lemma}`, { gender: 'feminine' }),
  );
  const far = Array.from({ length: 1000 }, (_, index) =>
    word(`w_far${String(index)}x`, { gender: 'masculine' }),
  );

  it('are never offered, in the nearest tier or behind it', () => {
    const unfit = new Set<Word>([near[0], far[0]].filter((each) => each !== undefined));
    for (const seed of SEEDS) {
      const order = [
        ...distractorOrder(answer, [...far, ...near], seededRandom(seed), comparison, (each) =>
          unfit.has(each),
        ),
      ];
      expect(order).toHaveLength(far.length + near.length - unfit.size);
      expect(order.some((each) => unfit.has(each))).toBe(false);
      expect(
        order
          .slice(0, 3)
          .map(({ lemma }) => lemma)
          .sort(),
      ).toEqual(['land', 'sand', 'wand']);
    }
  });

  it('are asked about only among the Words that end like the answer, while those are enough', () => {
    const others = [...far, ...near];
    for (const seed of SEEDS) {
      const asked: Word[] = [];
      const first = firstOf(
        distractorOrder(answer, others, seededRandom(seed), comparison, (each) => {
          asked.push(each);
          return each === near[0];
        }),
        3,
      );
      expect(first.map(({ lemma }) => lemma).sort()).toEqual(['land', 'sand', 'wand']);
      expect(asked.length).toBeLessThanOrEqual(near.length);
    }
  });

  it('draws the same order from one list whatever was drawn from it before', () => {
    const others = [...far, ...near];
    const drawn = () => [...distractorOrder(answer, others, seededRandom(7), comparison)];
    const before = drawn();
    firstOf(distractorOrder(near[1] ?? answer, others, seededRandom(3), comparison), 2);
    expect(drawn()).toEqual(before);
  });
});

describe('the Word Distractors the fit offers', () => {
  const fillers = ['вирій', 'оброк', 'ослін', 'бекеш'].map((lemma) => word(`w_${lemma}`));
  const comparison = createTextComparison(
    testEdition({ languageTraits: { reflexiveEndings: ['ся', 'сь'] } }),
  );
  const lemmasOf = (answer: Word, others: readonly Word[], seed: number) =>
    Array.from(
      distractorOrder(answer, others, seededRandom(seed), comparison),
      ({ lemma }) => lemma,
    );

  it('never are of another part of speech', () => {
    const answer = word('w_walking');
    const verbs = ['talk', 'sing'].map((lemma) => word(`w_${lemma}`, { partOfSpeech: 'verb' }));

    for (const seed of SEEDS)
      expect(lemmasOf(answer, [...verbs, ...fillers], seed).sort()).toEqual(
        fillers.map(({ lemma }) => lemma).sort(),
      );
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

describe("the Word Distractors of the answer's Category and rarity", () => {
  const comparison = createTextComparison(testEdition());
  const noun = (
    lemma: string,
    categoryId: string,
    rarity: Word['rarity'],
    overrides: Partial<Word> = {},
  ) => word(`w_${lemma}`, { gender: 'feminine', categoryId, rarity, ...overrides });
  const lemmasOf = (answer: Word, others: readonly Word[], seed: number) =>
    Array.from(
      distractorOrder(answer, others, seededRandom(seed), comparison),
      ({ lemma }) => lemma,
    );

  it('are three Words of its Category and a rarity at most 1 away, when there are three', () => {
    const answer = noun('hand', 'body', 4);
    const close = [noun('rose', 'body', 3), noun('sea', 'body', 4), noun('tree', 'body', 5)];
    // Each ends just like the answer, so only its Category or rarity keeps it back.
    const others = [
      noun('band', 'body', 2),
      noun('land', 'home', 4),
      noun('sand', 'home', 5),
      noun('wand', 'home', 1),
    ];

    for (const seed of SEEDS)
      expect(
        lemmasOf(answer, [...others, ...close], seed)
          .slice(0, 3)
          .sort(),
      ).toEqual(['rose', 'sea', 'tree']);
  });

  it('are filled from the next level when too few are close, so the Round still has three', () => {
    const answer = noun('hand', 'body', 3);
    const others = [
      noun('wand', 'home', 2),
      noun('band', 'body', 5),
      noun('rose', 'body', 4),
      noun('land', 'home', 5),
    ];

    for (const seed of SEEDS) {
      const order = lemmasOf(answer, others, seed);
      // Its Category and rarity, then its Category, then its rarity, then the rest.
      expect(order).toEqual(['rose', 'band', 'wand', 'land']);
    }
  });

  it('still put the form of the answer first, before its Category', () => {
    const answer = noun('ножиці', 'home', 3, { gender: 'plural-only' });
    const sameCategory = ['пилка', 'голка', 'праска'].map((lemma) => noun(lemma, 'home', 3));
    const pluralOnly = noun('граблі', 'field', 1, { gender: 'plural-only' });

    for (const seed of SEEDS)
      expect(lemmasOf(answer, [...sameCategory, pluralOnly], seed)[0]).toBe('граблі');
  });

  it('never are a rarity-1 Word for a rarity 4–5 answer while another candidate exists', () => {
    const common = [noun('band', 'body', 1), noun('land', 'body', 1)];
    // Another Category, a rarity far off, another gender and number, no shared ending.
    const fallback = noun('вила', 'field', 2, { gender: 'plural-only' });

    for (const rarity of [4, 5] as const)
      for (const seed of SEEDS) {
        const order = lemmasOf(noun('hand', 'body', rarity), [...common, fallback], seed);
        expect(order[0]).toBe('вила');
        expect(order.slice(1).sort()).toEqual(['band', 'land']);
        expect(lemmasOf(noun('hand', 'body', rarity), common, seed).sort()).toEqual([
          'band',
          'land',
        ]);
      }
  });

  it('read the close Words of its Category without asking about or shuffling the rest', () => {
    const answer = noun('hand', 'body', 4);
    const close = [noun('band', 'body', 4), noun('land', 'body', 5), noun('sand', 'body', 3)];
    const far = Array.from({ length: 1000 }, (_, index) =>
      noun(`far${String(index)}x`, 'body', 4, { gender: 'masculine' }),
    );
    const elsewhere = Array.from({ length: 1000 }, (_, index) =>
      noun(`and${String(index)}and`, 'home', 4),
    );
    const others = [...far, ...elsewhere, ...close];
    for (const seed of SEEDS) {
      const random = countingRandom(seed);
      let asked = 0;
      const first = firstOf(
        distractorOrder(answer, others, random, comparison, () => {
          asked += 1;
          return false;
        }),
        3,
      );
      expect(first.map(({ lemma }) => lemma).sort()).toEqual(['band', 'land', 'sand']);
      expect(random.draws()).toBeLessThan(close.length);
      expect(asked).toBeLessThanOrEqual(close.length);
    }
  });

  it('read the Words of another Category ending like the answer without walking them all', () => {
    const answer = noun('hand', 'body', 4);
    const far = Array.from({ length: 1000 }, (_, index) =>
      noun(`far${String(index)}x`, 'home', 4, { gender: 'masculine' }),
    );
    const sameCategory = noun('band', 'body', 4);
    const elsewhere = [noun('land', 'home', 4), noun('sand', 'home', 5)];
    for (const seed of SEEDS) {
      let asked = 0;
      const first = firstOf(
        distractorOrder(
          answer,
          [...far, sameCategory, ...elsewhere],
          seededRandom(seed),
          comparison,
          () => {
            asked += 1;
            return false;
          },
        ),
        3,
      );
      expect(first[0]?.lemma).toBe('band');
      expect(
        first
          .slice(1)
          .map(({ lemma }) => lemma)
          .sort(),
      ).toEqual(['land', 'sand']);
      expect(asked).toBeLessThan(20);
    }
  });
});

function correction(
  id: string,
  correctionType: CorrectionType,
  {
    nonStandardForm = `bad ${id.slice(2)}`,
    standardEquivalents = [`good ${id.slice(2)}`],
    sentence = `They said ${nonStandardForm} again.`,
    retired = false,
  }: {
    nonStandardForm?: string;
    standardEquivalents?: Correction['standardEquivalents'];
    sentence?: string;
    retired?: boolean;
  } = {},
): Correction {
  return {
    kind: 'correction',
    id,
    nonStandardForm,
    correctionType,
    standardEquivalents,
    explanation: `Why ${id.slice(2)} reads better.`,
    examplePair: { nonStandard: sentence, standard: `They said ${id.slice(2)} right.` },
    categoryId: 'everyday',
    sources: [{ title: 'Test source' }],
    literaryUses: [],
    retired,
  };
}

function marked(
  id: string,
  correctionType: CorrectionType,
  {
    nonStandardForm,
    standardEquivalents,
    nonStandard,
    standard,
  }: {
    nonStandardForm: string;
    standardEquivalents: Correction['standardEquivalents'];
    nonStandard: string;
    standard: string;
  },
): Correction {
  return {
    ...correction(id, correctionType, { nonStandardForm, standardEquivalents }),
    examplePair: { nonStandard, standard },
  };
}

describe('the Distractors a Round of «Обери правильне» offers', () => {
  const asWritten = (id: string, main: string) =>
    marked(id, 'calque', {
      nonStandardForm: `not ${main}`,
      standardEquivalents: [main],
      nonStandard: `Say not ${main}.`,
      standard: `Say **${main}**.`,
    });

  it('end like the right form over their last three letters, not two', () => {
    const answer = asWritten('c_dress', 'вбрання');
    const fitting = ['оновлення', 'тренування', 'вподобання'].map((main, index) =>
      asWritten(`c_fit${String(index)}`, main),
    );
    const near = ['пісня', 'вишня', 'кухня'].map((main, index) =>
      asWritten(`c_near${String(index)}`, main),
    );
    for (const seed of [1, 2, 3, 4]) {
      const round = fitRound({
        answer,
        eligible: [answer, ...near, ...fitting],
        next: [],
        weakNext: new Set(),
        upTo: 1,
        round: 1,
        random: seededRandom(seed),
        edition: testEdition(),
        comparison: testLanguage,
      });
      if (round?.form !== 'pick') throw new Error('No pick Round');
      expect(round.options.map(({ text }) => text).sort()).toEqual(
        ['вбрання', 'оновлення', 'тренування', 'вподобання'].sort(),
      );
    }
  });
});

describe('the Distractors a Round of an inflected right form offers', () => {
  /** An anglicism whose standard sentence marks its main equivalent inflected as `form`. */
  const inflected = (id: string, main: string, form: string) =>
    marked(id, 'anglicism', {
      nonStandardForm: `not ${main}`,
      standardEquivalents: [main],
      nonStandard: `Say not ${main}.`,
      standard: `Тут **${form}** було.`,
    });

  const offer = marked('c_offer', 'anglicism', {
    nonStandardForm: 'офер',
    standardEquivalents: ['пропозиція'],
    nonStandard: 'Вона отримала офер від нової компанії.',
    standard: 'Вона отримала **пропозицію** від нової компанії.',
  });
  const failure = inflected('c_fail', 'невдача', 'невдачею');
  const loser = inflected('c_loser', 'невдаха', 'невдахою');
  const trick = inflected('c_hack', 'хитрість', 'хитрістю');
  const deadline = inflected('c_deadline', 'термін', 'терміном');

  const distractorsOf = (eligible: readonly Correction[], seed: number) => {
    const round = fitRound({
      answer: offer,
      eligible: [offer, ...eligible],
      next: [],
      weakNext: new Set(),
      upTo: 1,
      round: 1,
      random: seededRandom(seed),
      edition: testEdition(),
      comparison: testLanguage,
    });
    if (round?.form !== 'pick') throw new Error('No pick Round');
    return round.options.filter((_, place) => place !== round.correct).map(({ text }) => text);
  };

  const fitting = [
    inflected('c_pitch', 'презентація', 'презентацію'),
    inflected('c_info', 'інформація', 'інформацію'),
    inflected('c_idea', 'ідея', 'ідею'),
  ];

  it('are the shapes inflected like the right form, never a form of another case', () => {
    for (const seed of [1, 2, 3, 4, 5, 6])
      expect(distractorsOf([failure, loser, trick, ...fitting], seed).sort()).toEqual(
        ['ідею', 'інформацію', 'презентацію'].sort(),
      );
  });

  it('are main equivalents as written, the right one too, when only two shapes fit, never a form of another case', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const round = fitRound({
        answer: offer,
        eligible: [offer, failure, loser, trick, ...fitting.slice(0, 2)],
        next: [],
        weakNext: new Set(),
        upTo: 1,
        round: 1,
        random: seededRandom(seed),
        edition: testEdition(),
        comparison: testLanguage,
      });
      if (round?.form !== 'pick') throw new Error('No pick Round');
      const texts = round.options.map(({ text }) => text);

      expect(round.options[round.correct]?.text).toBe('пропозиція');
      for (const inflectedForm of ['невдачею', 'невдахою', 'хитрістю', 'презентацію', 'інформацію'])
        expect(texts).not.toContain(inflectedForm);
    }
  });

  it('are main equivalents as written when no shape fits, never two a few letters apart', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const distractors = distractorsOf([failure, loser, trick, deadline], seed);

      expect(distractors).toEqual(expect.arrayContaining(['хитрість', 'термін']));
      expect(['невдача', 'невдаха']).toContain(
        distractors.find((text) => !['хитрість', 'термін'].includes(text)),
      );
    }
  });

  it('still takes two a few letters apart when the pool holds no others', () => {
    expect(distractorsOf([failure, loser, trick], 1).sort()).toEqual(
      ['невдача', 'невдаха', 'хитрість'].sort(),
    );
  });
});

describe('the Distractors a Round of «Обери правильне» offers, by part of speech and form', () => {
  /** The Edition's language, whose reflexive endings tell a reflexive verb. */
  const uk = language({ sortLocale: 'uk', reflexiveEndings: ['ся', 'сь'] });

  /** A Correction whose standard sentence marks its main equivalent as `form`. */
  const standing = (
    id: string,
    correctionType: CorrectionType,
    main: string,
    form: string = main,
  ): Correction =>
    marked(id, correctionType, {
      nonStandardForm: `not ${main}`,
      standardEquivalents: [main],
      nonStandard: `Say not ${main}.`,
      standard: `Тут **${form}** було.`,
    });

  const distractorsOf = (
    answer: Correction,
    eligible: readonly Correction[],
    seed: number,
  ): string[] => {
    const round = fitRound({
      answer,
      eligible: [answer, ...eligible],
      next: [],
      weakNext: new Set(),
      upTo: 1,
      round: 1,
      random: seededRandom(seed),
      edition: testEdition(),
      comparison: uk,
    });
    if (round?.form !== 'pick') throw new Error('No pick Round');
    return round.options
      .filter((_, place) => place !== round.correct)
      .map(({ text }) => text)
      .sort();
  };

  const nouns = [
    standing('c_cleaning', 'anglicism', 'прибирання'),
    standing('c_cover', 'anglicism', 'переспів'),
    standing('c_keeper', 'anglicism', 'воротар'),
    standing('c_refund', 'anglicism', 'повернення коштів'),
  ];
  const adjective = standing('c_craft', 'anglicism', 'ремісничий');

  it('are verbs for a verb, a reflexive one too, while other verbs are left', () => {
    const search = standing('c_google', 'anglicism', 'шукати', 'шукав');
    const verbs = [
      standing('c_implement', 'anglicism', 'впроваджувати'),
      standing('c_use', 'anglicism', 'користуватися', 'користуюся'),
    ];
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const distractors = distractorsOf(search, [...nouns, adjective, ...verbs], seed);

      expect(distractors).toEqual(expect.arrayContaining(['впроваджувати', 'користуватися']));
    }
  });

  const followers = standing('c_follower', 'anglicism', 'підписник', 'підписників');
  const teen = standing('c_teen', 'anglicism', 'підліток', 'підлітків');
  const broker = standing('c_broker', 'anglicism', 'посередник', 'посередника');

  it('are nouns in the case the sentence needs while three take it', () => {
    const pool = [
      ...nouns,
      adjective,
      teen,
      broker,
      standing('c_member', 'anglicism', 'учасник', 'учасників'),
      standing('c_listener', 'anglicism', 'слухач', 'слухачів'),
    ];
    for (const seed of [1, 2, 3, 4, 5, 6])
      expect(distractorsOf(followers, pool, seed)).toEqual(
        ['підлітків', 'учасників', 'слухачів'].sort(),
      );
  });

  it('are main equivalents as written, nouns ending like its noun first, when fewer take the case', () => {
    const pool = [...nouns, adjective, teen, broker];
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const distractors = distractorsOf(followers, pool, seed);

      expect(distractors).toEqual(expect.arrayContaining(['підліток', 'посередник']));
      expect(['прибирання', 'переспів', 'воротар', 'повернення коштів', 'ремісничий']).toContain(
        distractors.find((text) => !['підліток', 'посередник'].includes(text)),
      );
    }
  });

  it('take a fitting form of another Correction Type over an unfitting one of the same Type', () => {
    const parts = standing('c_parts', 'surzhyk', 'запчастини');
    const sameType = [
      standing('c_always', 'surzhyk', 'завжди'),
      standing('c_call', 'surzhyk', 'дзвонити'),
      standing('c_fees', 'surzhyk', 'збори'),
    ];
    const otherType = [
      standing('c_news', 'calque', 'новини'),
      standing('c_tires', 'russianism', 'шини'),
      standing('c_pills', 'officialese', 'таблетки'),
    ];
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const distractors = distractorsOf(parts, [...sameType, ...otherType], seed);

      expect(distractors).toEqual(expect.arrayContaining(['новини', 'шини']));
    }
  });

  it('take one of the same Correction Type when it fits as well as one of another', () => {
    const parts = standing('c_parts', 'surzhyk', 'запчастини');
    const pool = [
      standing('c_news', 'calque', 'новини'),
      standing('c_tires', 'russianism', 'шини'),
      standing('c_lines', 'surzhyk', 'лінії'),
      standing('c_bins', 'surzhyk', 'смітники'),
      standing('c_pills', 'officialese', 'таблетки'),
    ];
    for (const seed of [1, 2, 3, 4, 5, 6])
      expect(distractorsOf(parts, pool, seed)).toEqual(['новини', 'смітники', 'шини'].sort());
  });
});

describe('the Distractors a Round of «Обери правильне» offers when few fit its part of speech', () => {
  /** The Edition's language, with the signs that tell its parts of speech. */
  const uk = language({
    sortLocale: 'uk',
    reflexiveEndings: ['ся', 'сь'],
    partOfSpeechSigns: {
      verb: { endings: ['ти', 'тися', 'тись'] },
      adjective: { endings: ['ий', 'ній'] },
      adverb: { words: ['легко'] },
      preposition: { words: ['щодо'] },
      conjunction: { words: ['бо'] },
      interjection: { words: ['ого'] },
    },
  });

  /** A Correction whose standard sentence marks its main equivalent as `form`. */
  const standing = (id: string, main: string, form: string = main): Correction =>
    marked(id, 'anglicism', {
      nonStandardForm: `not ${main}`,
      standardEquivalents: [main],
      nonStandard: `Say not ${main}.`,
      standard: `Тут **${form}** було.`,
    });

  const roundOf = (answer: Correction, eligible: readonly Correction[], seed: number) =>
    fitRound({
      answer,
      eligible: [answer, ...eligible],
      next: [],
      weakNext: new Set(),
      upTo: 1,
      round: 1,
      random: seededRandom(seed),
      edition: testEdition(),
      comparison: uk,
    });

  const distractorsOf = (answer: Correction, eligible: readonly Correction[], seed: number) => {
    const round = roundOf(answer, eligible, seed);
    if (round?.form !== 'pick') throw new Error('No pick Round');
    return round.options
      .filter((_, place) => place !== round.correct)
      .map(({ text }) => text)
      .sort();
  };

  const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
  const wow = standing('c_wow', 'ого');
  const because = standing('c_because', 'бо');
  const regarding = standing('c_regarding', 'щодо');
  const easily = standing('c_easily', 'легко');
  const handy = standing('c_handy', 'зручний');

  it('are never function words or an adverb next to a noun in another case («скамом»)', () => {
    const scam = standing('c_scam', 'шахрайство', 'шахрайством');
    const pool = [
      standing('c_workshop', 'практикум'),
      standing('c_fake', 'підробка'),
      standing('c_screenshot', 'знімок екрана'),
      easily,
      wow,
    ];
    for (const seed of seeds)
      expect(distractorsOf(scam, pool, seed)).toEqual(
        ['знімок екрана', 'підробка', 'практикум'].sort(),
      );
  });

  it('are never interjections, prepositions or conjunctions that end like the answer («приємного апетиту»)', () => {
    const tasty = standing('c_tasty', 'смачного');
    const pool = [
      wow,
      regarding,
      because,
      standing('c_cleaning', 'прибирання'),
      standing('c_cover', 'переспів'),
      standing('c_keeper', 'воротар'),
    ];
    for (const seed of seeds)
      expect(distractorsOf(tasty, pool, seed)).toEqual(
        ['воротар', 'переспів', 'прибирання'].sort(),
      );
  });

  it('are never an adjective among nouns while nouns are left («Ретейл зріс»)', () => {
    const retail = standing('c_retail', 'роздріб');
    const pool = [
      standing('c_fake', 'підробка'),
      standing('c_lifestyle', 'спосіб життя'),
      handy,
      standing('c_keeper', 'воротар'),
    ];
    for (const seed of seeds)
      expect(distractorsOf(retail, pool, seed)).toEqual(
        ['воротар', 'підробка', 'спосіб життя'].sort(),
      );
  });

  it('are phrases of as many words for a phrase, never a lone interjection («Надішли мені скріншот»)', () => {
    const screenshot = standing('c_screenshot', 'знімок екрана');
    const pool = [
      standing('c_backup', 'резервна копія'),
      standing('c_handmade', 'ручна робота'),
      standing('c_stakeholder', 'зацікавлена сторона'),
      wow,
      because,
    ];
    for (const seed of seeds)
      expect(distractorsOf(screenshot, pool, seed)).toEqual(
        ['зацікавлена сторона', 'резервна копія', 'ручна робота'].sort(),
      );
  });

  it('are verbs only for a verb, and no Round with fewer than three', () => {
    const search = standing('c_google', 'шукати', 'шукав');
    const pool = [
      standing('c_implement', 'впроваджувати'),
      standing('c_cover', 'переспів'),
      handy,
      wow,
    ];
    for (const seed of seeds) {
      expect(roundOf(search, pool, seed)).toBe(undefined);
      expect(
        distractorsOf(
          search,
          [...pool, standing('c_read', 'читати'), standing('c_write', 'писати')],
          seed,
        ),
      ).toEqual(['впроваджувати', 'писати', 'читати'].sort());
    }
  });

  it('leave no Round when too few share its part of speech, never another kind in their place', () => {
    const retail = standing('c_retail', 'роздріб');
    const pool = [standing('c_fake', 'підробка'), handy, easily, wow, because, regarding];
    for (const seed of seeds) expect(roundOf(retail, pool, seed)).toBe(undefined);
  });

  it('are function words of the same kind only for a function word', () => {
    const pool = [standing('c_cleaning', 'прибирання'), standing('c_cover', 'переспів'), wow];
    for (const seed of seeds) expect(roundOf(regarding, [because, ...pool], seed)).toBe(undefined);
  });
});

describe('the right option a Round of «Обери правильне» offers when few Distractors take its form', () => {
  /** The Edition's language, with the signs that tell its parts of speech. */
  const uk = language({
    sortLocale: 'uk',
    reflexiveEndings: ['ся', 'сь'],
    partOfSpeechSigns: { verb: { endings: ['ти', 'тися', 'тись'] } },
  });

  /** A Correction whose standard sentence marks its main equivalent as `form`. */
  const standing = (id: string, main: string, form: string = main): Correction =>
    marked(id, 'surzhyk', {
      nonStandardForm: `not ${main}`,
      standardEquivalents: [main],
      nonStandard: `Say not ${main}.`,
      standard: `Тут **${form}** було.`,
    });

  const roundOf = (answer: Correction, eligible: readonly Correction[], seed: number) => {
    const round = fitRound({
      answer,
      eligible: [answer, ...eligible],
      next: [],
      weakNext: new Set(),
      upTo: 1,
      round: 1,
      random: seededRandom(seed),
      edition: testEdition(),
      comparison: uk,
    });
    if (round?.form !== 'pick') throw new Error('No pick Round');
    return {
      right: round.options[round.correct]?.text,
      sheet: round.sheet.answer.text,
      distractors: round.options
        .filter((_, place) => place !== round.correct)
        .map(({ text }) => text)
        .sort(),
    };
  };

  const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
  const infinitives = [
    standing('c_happen', 'траплятися'),
    standing('c_recover', 'отямитися'),
    standing('c_call', 'подзвонити'),
  ];

  it('is the main equivalent as written among infinitives («Ми вечорами смотримо фільми»)', () => {
    const watch = standing('c_watch', 'дивитися', 'дивимося');
    for (const seed of seeds)
      expect(roundOf(watch, infinitives, seed)).toEqual({
        right: 'дивитися',
        sheet: 'дивитися',
        distractors: ['отямитися', 'подзвонити', 'траплятися'],
      });
  });

  it('is the main equivalent as written among infinitives («Співставте ці два поняття»)', () => {
    const compare = marked('c_compare', 'calque', {
      nonStandardForm: 'співставляти',
      standardEquivalents: ['зіставляти'],
      nonStandard: '**Співставте** ці два поняття.',
      standard: '**Зіставте** ці два поняття.',
    });
    for (const seed of seeds) expect(roundOf(compare, infinitives, seed).right).toBe('зіставляти');
  });

  it('stays in the form the sentence needs while three Distractors take that form', () => {
    const watch = standing('c_watch', 'дивитися', 'дивимося');
    const inForm = [
      standing('c_learn', 'вчитися', 'вчимося'),
      standing('c_pray', 'молитися', 'молимося'),
      standing('c_boast', 'хвалитися', 'хвалимося'),
    ];
    for (const seed of seeds)
      expect(roundOf(watch, [...infinitives, ...inForm], seed)).toEqual({
        right: 'дивимося',
        sheet: 'дивимося',
        distractors: ['вчимося', 'молимося', 'хвалимося'],
      });
  });

  it('is the main equivalent as written when only two Distractors take its form, and they come as written too', () => {
    const watch = standing('c_watch', 'дивитися', 'дивимося');
    const inForm = [
      standing('c_learn', 'вчитися', 'вчимося'),
      standing('c_pray', 'молитися', 'молимося'),
    ];
    for (const seed of seeds) {
      const { right, distractors } = roundOf(watch, [...infinitives, ...inForm], seed);

      expect(right).toBe('дивитися');
      expect(distractors).toEqual(expect.arrayContaining(['вчитися', 'молитися']));
      expect(distractors).not.toEqual(expect.arrayContaining(['вчимося']));
    }
  });

  it('keeps a right form as written among nouns as written («Дякую за фідбек»)', () => {
    const feedback = standing('c_feedback', 'відгук');
    const nouns = [
      standing('c_hr', 'кадровик'),
      standing('c_teen', 'підліток', 'підлітків'),
      standing('c_speaker', 'речник'),
    ];
    for (const seed of seeds)
      expect(roundOf(feedback, nouns, seed)).toEqual({
        right: 'відгук',
        sheet: 'відгук',
        distractors: ['кадровик', 'підліток', 'речник'],
      });
  });
});

describe('the Distractors a Round of «Обери правильне» offers by the part of speech of the right option (sim 02.12)', () => {
  /** The Edition's language, with the signs the uk Edition gives the words below. */
  const uk = language({
    sortLocale: 'uk',
    reflexiveEndings: ['ся', 'сь'],
    partOfSpeechSigns: {
      verb: { endings: ['ти', 'тися', 'тись'] },
      adjective: { endings: ['ий', 'ній'] },
      adverb: { words: ['поруч', 'теж', 'також', 'досить', 'днями', 'легко'] },
      preposition: { words: ['упродовж', 'завдяки', 'протягом', 'залежно', 'щодо', 'від', 'по'] },
      conjunction: { words: ['бо', 'як'] },
      particle: { words: ['лише'] },
      interjection: { words: ['ого', 'ой', 'ах', 'ух'] },
    },
  });

  /** A Correction whose standard sentence marks its main equivalent as written. */
  const standing = (id: string, main: string): Correction =>
    marked(id, 'anglicism', {
      nonStandardForm: `not ${main}`,
      standardEquivalents: [main],
      nonStandard: `Say not ${main}.`,
      standard: `Тут **${main}** було.`,
    });

  const roundOf = (answer: Correction, eligible: readonly Correction[], seed: number) =>
    fitRound({
      answer,
      eligible: [answer, ...eligible],
      next: [],
      weakNext: new Set(),
      upTo: 1,
      round: 1,
      random: seededRandom(seed),
      edition: testEdition(),
      comparison: uk,
    });

  const distractorsOf = (answer: Correction, eligible: readonly Correction[], seed: number) => {
    const round = roundOf(answer, eligible, seed);
    if (round?.form !== 'pick') throw new Error('No pick Round');
    return round.options
      .filter((_, place) => place !== round.correct)
      .map(({ text }) => text)
      .sort();
  };

  const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
  const of = (main: string) => standing(`c_${main}`, main);

  it('are adverbs for an adverb («Хлопець стояв рядом» → поруч)', () => {
    const pool = ['їжа нашвидкуруч', 'завідувач', 'користувач', 'теж', 'також', 'досить'].map(of);
    for (const seed of seeds)
      expect(distractorsOf(of('поруч'), pool, seed)).toEqual(['досить', 'також', 'теж'].sort());
  });

  it('leave no Round for an adverb with too few adverbs, never a preposition or a noun filling in («Я тоже піду» → теж)', () => {
    const pool = ['кошик', 'розпродаж', 'упродовж', 'поруч'].map(of);
    for (const seed of seeds) expect(roundOf(of('теж'), pool, seed)).toBe(undefined);
  });

  it('are never an adverb or a preposition for a noun while nouns are left («Мультитаскінг»)', () => {
    const pool = ['досить', 'хитрість', 'можливість', 'відступ від теми', 'залежно від'].map(of);
    for (const seed of seeds)
      expect(distractorsOf(of('багатозадачність'), pool, seed)).toEqual(
        ['відступ від теми', 'можливість', 'хитрість'].sort(),
      );
  });

  it('leave no Round for an adverb among prepositions and phrases of another head («на днях» → днями)', () => {
    const pool = ['завдяки', 'двома словами', 'відступ від теми', 'залежно від', 'шахрайство'].map(
      of,
    );
    for (const seed of seeds) expect(roundOf(of('днями'), pool, seed)).toBe(undefined);
  });

  it('are other interjections alone for an interjection («Вау» → ого)', () => {
    const pool = ['ой', 'ах', 'ух', 'лише', 'бо', 'щодо', 'легко', 'шахрайство'].map(of);
    for (const seed of seeds)
      expect(distractorsOf(of('ого'), pool, seed)).toEqual(['ах', 'ой', 'ух'].sort());
  });

  it('leave no Round for an interjection with too few others, never a particle, an adverb, a noun, a preposition or a conjunction in their place', () => {
    const pool = ['ой', 'лише', 'бо', 'щодо', 'як', 'легко', 'теж', 'шахрайство'].map(of);
    for (const seed of seeds) expect(roundOf(of('ого'), pool, seed)).toBe(undefined);
  });
});

describe('the Distractors a Round of «Обери правильне» offers for a noun', () => {
  /** The Edition's language, with the classes of nouns that take the same case forms. */
  const uk = language({
    sortLocale: 'uk',
    partOfSpeechSigns: { verb: { endings: ['ти'] } },
    nounClasses: {
      masculine: ['відгук', 'цінник', 'рецепт', 'обід'],
      masculineAnimate: ['кадровик', 'речник', 'підліток'],
      feminine: ['сторона'],
    },
  });
  const noun = (id: string, main: string): Correction =>
    marked(id, 'calque', {
      nonStandardForm: `not ${main}`,
      standardEquivalents: [main],
      nonStandard: `Дякую за not ${main}.`,
      standard: `Дякую за **${main}**.`,
    });
  const roundOf = (answer: Correction, eligible: readonly Correction[], seed: number) =>
    fitRound({
      answer,
      eligible: [answer, ...eligible],
      next: [],
      weakNext: new Set(),
      upTo: 1,
      round: 1,
      random: seededRandom(seed),
      edition: testEdition(),
      comparison: uk,
    });
  const feedback = noun('c_feedback', 'відгук');
  const pool = [
    noun('c_hr', 'кадровик'),
    noun('c_speaker', 'речник'),
    noun('c_stakeholder', 'зацікавлена сторона'),
    noun('c_price', 'цінник'),
    noun('c_recipe', 'рецепт'),
    noun('c_seek', 'шукати'),
    noun('c_unknown', 'щось'),
  ];

  it('are nouns of the right one’s class alone, whatever else is left', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const round = roundOf(feedback, [...pool, noun('c_lunch', 'обід')], seed);
      if (round?.form !== 'pick') throw new Error('No pick Round');

      expect(round.options.map(({ text }) => text).sort()).toEqual(
        ['відгук', 'обід', 'рецепт', 'цінник'].sort(),
      );
    }
  });

  it('leave no Round with fewer than three of them', () => {
    for (const seed of [1, 2, 3]) expect(roundOf(feedback, pool, seed)).toBe(undefined);
  });

  it('are words no class lists either for a right option no class lists, its part of speech unknown', () => {
    for (const seed of [1, 2, 3]) {
      const round = roundOf(
        noun('c_other', 'щастя'),
        [...pool, noun('c_joy', 'радість'), noun('c_calm', 'спокій')],
        seed,
      );
      if (round?.form !== 'pick') throw new Error('No pick Round');

      expect(round.options.map(({ text }) => text).sort()).toEqual(
        ['щастя', 'щось', 'радість', 'спокій'].sort(),
      );
    }
  });
});

describe('the Distractors a Round of «Обери правильне» offers by the right option’s head (sim replay 02.12)', () => {
  /** The Edition's language, with the signs and noun classes the uk Edition gives the words below. */
  const uk = language({
    sortLocale: 'uk',
    reflexiveEndings: ['ся', 'сь'],
    partOfSpeechSigns: {
      verb: { endings: ['ти', 'тися', 'тись', 'чи'] },
      adjective: { endings: ['ий', 'ній'] },
      adverb: {
        words: ['раптом', 'загалом', 'тепер', 'легко'],
        phrases: ['до речі', 'одне слово', 'між іншим'],
      },
      preposition: {
        words: ['з', 'на', 'до', 'між', 'протягом', 'згідно', 'відповідно'],
        phrases: ['зважаючи на'],
      },
    },
    nounClasses: {
      masculine: ['приклад', 'наказ', 'рік'],
      feminine: ['задача'],
      neuter: ['запитання', "м'ясо", 'слово'],
      plural: ['помилки'],
    },
  });

  /** A Correction whose standard sentence marks its main equivalent as written. */
  const of = (main: string): Correction =>
    marked(`c_${main}`, 'calque', {
      nonStandardForm: `not ${main}`,
      standardEquivalents: [main],
      nonStandard: `Say not ${main}.`,
      standard: `Тут **${main}** було.`,
    });

  const roundOf = (main: string, pool: readonly string[], seed: number) =>
    fitRound({
      answer: of(main),
      eligible: [of(main), ...pool.map(of)],
      next: [],
      weakNext: new Set(),
      upTo: 1,
      round: 1,
      random: seededRandom(seed),
      edition: testEdition(),
      comparison: uk,
    });

  const distractorsOf = (main: string, pool: readonly string[], seed: number): string[] => {
    const round = roundOf(main, pool, seed);
    if (round?.form !== 'pick') throw new Error('No pick Round');
    return round.options
      .filter((_, place) => place !== round.correct)
      .map(({ text }) => text)
      .sort();
  };

  const seeds = [1, 2, 3, 4, 5, 6, 7, 8];

  it('are no verb phrases for a preposition («Виходячи з бюджету» → зважаючи на)', () => {
    const verbs = ['ставити запитання', 'наводити приклад', "розв'язати задачу"];
    for (const seed of seeds) {
      expect(roundOf('зважаючи на', verbs, seed)).toBe(undefined);
      expect(
        distractorsOf(
          'зважаючи на',
          [...verbs, 'згідно з наказом', 'протягом року', 'відповідно до'],
          seed,
        ),
      ).toEqual(['відповідно до', 'згідно з наказом', 'протягом року'].sort());
    }
  });

  it('are no prepositional phrases for an adverb («Вдруг» → раптом)', () => {
    const pool = ['загалом', 'згідно з наказом', 'протягом року'];
    for (const seed of seeds) {
      expect(roundOf('раптом', pool, seed)).toBe(undefined);
      expect(distractorsOf('раптом', [...pool, 'тепер', 'легко'], seed)).toEqual(
        ['загалом', 'легко', 'тепер'].sort(),
      );
    }
  });

  it('are no noun phrases for a discourse word («Кстаті» → до речі)', () => {
    const pool = ["жорстке м'ясо", 'одне слово', 'численні помилки'];
    for (const seed of seeds) {
      expect(roundOf('до речі', pool, seed)).toBe(undefined);
      expect(distractorsOf('до речі', [...pool, 'між іншим', 'загалом'], seed)).toEqual(
        ['загалом', 'між іншим', 'одне слово'].sort(),
      );
    }
  });
});

describe('the Distractors a Round of «Обери правильне» offers, whatever the case and Stress marks of their words', () => {
  /** The Edition's language, with the signs and noun classes the words below are read by. */
  const uk = language({
    sortLocale: 'uk',
    partOfSpeechSigns: {
      verb: { endings: ['ти'] },
      adjective: { endings: ['ий'] },
      adverb: { words: ['легко', 'раптом', 'тепер', 'загалом'] },
    },
    nounClasses: {
      masculine: ['відгук', 'знімок', 'кінець', 'приклад'],
      feminine: ['сторона'],
    },
  });

  /** A Correction whose standard sentence marks its main equivalent as written. */
  const of = (main: string): Correction =>
    marked(`c_${main}`, 'calque', {
      nonStandardForm: `not ${main}`,
      standardEquivalents: [main],
      nonStandard: `Say not ${main}.`,
      standard: `Тут **${main}** було.`,
    });

  const distractorsOf = (main: string, pool: readonly string[], seed: number): string[] => {
    const round = fitRound({
      answer: of(main),
      eligible: [of(main), ...pool.map(of)],
      random: seededRandom(seed),
      comparison: uk,
    });
    if (round?.form !== 'pick') throw new Error('No pick Round');
    return round.options
      .filter((_, place) => place !== round.correct)
      .map(({ text }) => text)
      .sort();
  };

  const seeds = [1, 2, 3, 4, 5, 6];

  it('are of the part of speech the signs name, whatever the case and Stress marks, each opening in the case of the right one', () => {
    const pool = ['РАПТОМ', 'те́пер', 'Загалом', 'Зручний', 'шукати', 'відгук'];
    for (const seed of seeds)
      expect(distractorsOf('Ле́гко', pool, seed)).toEqual(['РАПТОМ', 'Загалом', 'Те́пер'].sort());
  });

  it('are nouns of the class the first listed word of each names, whatever its case and Stress marks', () => {
    const pool = [
      'знімок екрана',
      'щасливий кінець',
      'ПРИКЛАД',
      'зацікавлена сторона',
      'відгуку',
      'зручний',
    ];
    for (const seed of seeds)
      expect(distractorsOf('Ві́дгук', pool, seed)).toEqual(
        ['ПРИКЛАД', 'Знімок екрана', 'Щасливий кінець'].sort(),
      );
  });
});

describe('the Distractors a Round of «Обери правильне» offers for an interjection or an adjective (sim replay 02.12)', () => {
  /** The Edition's language, with the signs and noun classes the uk Edition gives the words below. */
  const uk = language({
    sortLocale: 'uk',
    partOfSpeechSigns: {
      adjective: { endings: ['ий', 'ній'] },
      interjection: { words: ['ого', 'ой', 'вибач', 'дякую'] },
    },
    nounClasses: {
      masculine: ['кінець'],
      masculineAnimate: ['користувач'],
      feminine: ['зустріч', 'їжа'],
    },
  });

  /** A Correction whose standard sentence marks its main equivalent as written. */
  const of = (main: string): Correction =>
    marked(`c_${main}`, 'anglicism', {
      nonStandardForm: `not ${main}`,
      standardEquivalents: [main],
      nonStandard: `Тут not ${main}.`,
      standard: `Тут **${main}**.`,
    });

  const roundOf = (main: string, pool: readonly string[], seed: number) =>
    fitRound({
      answer: of(main),
      eligible: [of(main), ...pool.map(of)],
      random: seededRandom(seed),
      comparison: uk,
    });

  const optionsOfRound = (main: string, pool: readonly string[], seed: number): string[] => {
    const round = roundOf(main, pool, seed);
    if (round?.form !== 'pick') throw new Error('No pick Round');
    return round.options.map(({ text }) => text).sort();
  };

  const seeds = [1, 2, 3, 4, 5, 6, 7, 8];

  it('are no nouns for an interjection («Сорі, я запізнився» → вибач)', () => {
    const nouns = ['зустріч', 'користувач', 'їжа нашвидкуруч'];
    for (const seed of seeds) {
      expect(roundOf('вибач', nouns, seed)).toBe(undefined);
      expect(optionsOfRound('вибач', [...nouns, 'ого', 'ой', 'дякую'], seed)).toEqual(
        ['вибач', 'дякую', 'ого', 'ой'].sort(),
      );
    }
  });

  it('are no noun phrases for an adjective («рандомний» → випадковий)', () => {
    const pool = ['зручний', 'щасливий кінець', 'ремісничий'];
    for (const seed of seeds) {
      expect(roundOf('випадковий', pool, seed)).toBe(undefined);
      expect(optionsOfRound('випадковий', [...pool, 'цікавий'], seed)).toEqual(
        ['випадковий', 'зручний', 'ремісничий', 'цікавий'].sort(),
      );
    }
  });
});

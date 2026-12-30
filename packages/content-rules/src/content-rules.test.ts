import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

import {
  EditionConfigSchema,
  FeatureSwitchStateSchema,
  featureSwitchStates,
  STRESS_MARK,
  type CrosswordDay,
} from '@slovo/contracts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  checkContentSet,
  checksumOf,
  checkWrite,
  checkWrites,
  contentSetOf,
  dateAfter,
  parseRecord,
  recordIdOf,
  type AuthoredRecord,
  type ContentSet,
  type RecordKind,
  type Refusal,
  type RuleName,
  plainText,
  wordKey,
} from './index';

type Json = Record<string, unknown>;

function fixture(name: string): unknown {
  return JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));
}

// The fixture states only the switches it turns off; the rest come on from the catalogue.
const raw = z
  .looseObject({ featureSwitches: z.record(z.string(), FeatureSwitchStateSchema) })
  .parse(fixture('edition.json'));
const config = EditionConfigSchema.parse({
  ...raw,
  featureSwitches: featureSwitchStates(raw.featureSwitches),
});
const content = fixture('content.json') as { records: Json[]; curatedCollections: Json[] };
const today = new Date(2026, 10, 8);

const KINDS: readonly (readonly [prefix: string, kind: RecordKind])[] = [
  ['cc_', 'curatedCollection'],
  ['w_', 'word'],
  ['c_', 'correction'],
  ['i_', 'idiom'],
  ['r_', 'synonymRow'],
  ['t_', 'tip'],
];

function kindOf(id: string): RecordKind {
  const found = KINDS.find(([prefix]) => id.startsWith(prefix));
  if (found === undefined) throw new Error(`No kind for ${id}`);
  return found[1];
}

/** A record of the fixture parsed as its kind, from the file of its id. */
function parsed(json: Json, file = `${String(json['id'])}.json`): AuthoredRecord {
  const result = parseRecord(kindOf(String(json['id'])), file, json);
  if (!result.ok) throw new Error(JSON.stringify(result.refusals));
  return result.record;
}

function record(id: string, changes: Json = {}): Json {
  const found = [...content.records, ...content.curatedCollections].find((r) => r['id'] === id);
  if (found === undefined) throw new Error(`No fixture record ${id}`);
  return { ...structuredClone(found), ...changes };
}

const EMPTY: ContentSet = {
  words: [],
  corrections: [],
  idioms: [],
  synonymRows: [],
  tips: [],
  curatedCollections: [],
};

function setOf(records: readonly AuthoredRecord[], extra: Partial<ContentSet> = {}): ContentSet {
  const set = {
    words: records.flatMap((r) => (r.kind === 'word' ? [r] : [])),
    corrections: records.flatMap((r) => (r.kind === 'correction' ? [r] : [])),
    idioms: records.flatMap((r) => (r.kind === 'idiom' ? [r] : [])),
    synonymRows: records.flatMap((r) => (r.kind === 'synonymRow' ? [r] : [])),
    tips: records.flatMap((r) => (r.kind === 'tip' ? [r] : [])),
    curatedCollections: records.flatMap((r) => (r.kind === 'curatedCollection' ? [r] : [])),
  };
  return { ...EMPTY, ...set, ...extra };
}

/** The fixture set with some records changed by id and others added. */
function fixtureSet(
  changes: Record<string, Json> = {},
  added: readonly AuthoredRecord[] = [],
  extra: Partial<ContentSet> = {},
): ContentSet {
  const records = [...content.records, ...content.curatedCollections].map((json) =>
    parsed({ ...json, ...changes[String(json['id'])] }),
  );
  return setOf([...records, ...added], extra);
}

const rules = (refusals: readonly Refusal[]) => [...new Set(refusals.map(({ rule }) => rule))];

const day = (date: string, entryIds: readonly string[]): CrosswordDay => ({
  date,
  words: entryIds.map((entryId, row) => ({
    entryId,
    answer: 'слово',
    clue: 'Підказка.',
    row,
    column: 0,
    direction: 'across',
  })),
});

const days = [day('2026-11-01', ['w_fx0002', 'c_fx0001']), day('2026-11-02', ['w_fx0003'])];

describe('checkContentSet', () => {
  it('passes the valid fixture under every rule', () => {
    const set = fixtureSet({}, [], {
      crosswordDays: days,
    });
    expect(checkContentSet(config, set, { today })).toEqual([]);
  });

  const broken: readonly (readonly [RuleName, () => ContentSet])[] = [
    [
      'duplicate-id',
      () => fixtureSet({}, [parsed(record('w_fx0002', { lemma: 'балакуча' }), 'x.json')]),
    ],
    [
      'mixed-script',
      () => fixtureSet({ w_fx0002: { primaryDefinition: 'Який любить гoворити.' } }),
    ],
    ['stray-character', () => fixtureSet({ w_fx0002: { lemma: 'балакучий7' } })],
    ['unique-lemma', () => fixtureSet({}, [parsed(record('w_fx0002', { id: 'w_fx0009' }))])],
    ['unique-expression', () => fixtureSet({}, [parsed(record('i_fx0001', { id: 'i_fx0009' }))])],
    [
      'unique-synonym-text',
      () => {
        const row = record('r_fx0001') as { members: Json[] };
        return fixtureSet({ r_fx0001: { members: [row.members[0], ...row.members.slice(0, -1)] } });
      },
    ],
    ['stress', () => fixtureSet({ w_fx0002: { stress: [0] } })],
    ['marks-stress', () => fixtureSet({ w_fx0002: { stress: [] } })],
    ['wrong-stress', () => fixtureSet({ c_fx0005: { standardEquivalents: ['черговий'] } })],
    [
      'public-domain',
      () =>
        fixtureSet({
          c_fx0001: {
            literaryUses: [
              { author: 'Автор', work: 'Твір', authorDeathYear: 2000, text: 'Текст.' },
            ],
          },
        }),
    ],
    [
      'unique-tip-answers',
      () => {
        const { gameQuestion } = record('t_fx0001') as {
          gameQuestion: Json & { wrongAnswers: string[] };
        };
        const wrongAnswers = [gameQuestion['rightAnswer'], ...gameQuestion.wrongAnswers.slice(1)];
        return fixtureSet({ t_fx0001: { gameQuestion: { ...gameQuestion, wrongAnswers } } });
      },
    ],
    [
      'unique-tip-exceptions',
      () =>
        fixtureSet({
          t_fx0001: {
            exceptions: { explanation: 'Слова поза правилом.', words: ['буряк', 'Буряк'] },
          },
        }),
    ],
    ['word-category', () => fixtureSet({ w_fx0002: { categoryId: 'unknown' } })],
    ['correction-category', () => fixtureSet({ c_fx0001: { categoryId: 'unknown' } })],
    [
      'correction-distractor',
      () => fixtureSet({ c_fx0001: { distractors: ['ніколи', 'завжди', 'інколи'] } }),
    ],
    ['word-correction', () => fixtureSet({ w_fx0002: { correctionIds: ['c_zzzzzz'] } })],
    ['word-origin', () => fixtureSet({ w_fx0002: { origin: 'latin' } })],
    [
      'replaced-by',
      () =>
        fixtureSet({}, [
          parsed(record('w_fx0002', { id: 'w_fx0009', retired: true, replacedBy: 'w_zzzzzz' })),
        ]),
    ],
    [
      'synonym-row-word',
      () => {
        const { dominant } = record('r_fx0001') as { dominant: Json };
        return fixtureSet({ r_fx0001: { dominant: { ...dominant, wordId: 'w_zzzzzz' } } });
      },
    ],
    [
      'curated-collection-entry',
      () => fixtureSet({ cc_fx0001: { entryIds: ['w_fx0001', 'c_fx0003'] } }),
    ],
    ['curated-collection-pictogram', () => fixtureSet({ cc_fx0001: { pictogram: 'unknown' } })],
    [
      'crossword-day-entry',
      () => {
        const unknown = [day('2026-11-01', ['w_zzzzzz'])];
        return fixtureSet({}, [], {
          crosswordDays: unknown,
        });
      },
    ],
    [
      'crossword-days-gap',
      () => {
        const gap = [days[0], day('2026-11-03', ['w_fx0003'])].filter((d) => d !== undefined);
        return fixtureSet({}, [], {
          crosswordDays: gap,
        });
      },
    ],
    [
      'crossword-days-repeat',
      () => {
        const repeat = [days[0], day('2026-11-02', ['w_fx0002'])].filter((d) => d !== undefined);
        return fixtureSet({}, [], {
          crosswordDays: repeat,
        });
      },
    ],
  ];

  it.each(broken)('refuses a fixture that breaks %s, naming the rule', (rule, set) => {
    expect(rules(checkContentSet(config, set(), { today }))).toEqual([rule]);
  });

  it.each([
    ['a Synonym Row', 'r_fx0001', { meaning: 'Який любить гoворити.' }],
    ['a Tip', 't_fx0001', { explanation: 'Кажуть гoворити.' }],
  ])('refuses mixed scripts in %s', (_kind, id, changes) => {
    const refusals = checkContentSet(config, fixtureSet({ [id]: changes }), { today });
    expect(refusals.map(({ rule, entryId }) => [rule, entryId])).toEqual([['mixed-script', id]]);
  });

  it("refuses a Tip exception that is the Tip's own standard form", () => {
    const { standardForm } = record('t_fx0001') as { standardForm: string };
    const exceptions = { explanation: 'Слова поза правилом.', words: ['буряк', standardForm] };
    const refusals = checkContentSet(config, fixtureSet({ t_fx0001: { exceptions } }), { today });
    expect(refusals.map(({ rule, field }) => [rule, field])).toEqual([
      ['unique-tip-exceptions', 'exceptions.words.1'],
    ]);
  });

  it('refuses a Lemma that differs from another only in case', () => {
    const { lemma } = record('w_fx0002') as { lemma: string };
    const capital = `${lemma.charAt(0).toLocaleUpperCase('uk')}${lemma.slice(1)}`;
    const set = fixtureSet({}, [parsed(record('w_fx0002', { id: 'w_fx0009', lemma: capital }))]);
    expect(rules(checkContentSet(config, set, { today }))).toEqual(['unique-lemma']);
  });

  it('refuses a repeated word in a day that follows a gap', () => {
    const gap = [day('2026-11-01', ['w_fx0002']), day('2026-11-03', ['w_fx0002'])];
    const set = fixtureSet({}, [], {
      crosswordDays: gap,
    });
    expect(rules(checkContentSet(config, set, { today }))).toEqual([
      'crossword-days-gap',
      'crossword-days-repeat',
    ]);
  });

  it('refuses a fixture that breaks category-history, naming the rule', () => {
    const edition = { ...config, categoriesRequiringHistory: ['speech'] };
    expect(rules(checkContentSet(edition, fixtureSet(), { today }))).toEqual(['category-history']);
  });

  it.each([
    ['мoxo', 'Latin and Cyrillic'],
    ['мoxм', 'Cyrillic and Latin'],
    ['oммo', 'Latin and Cyrillic'],
  ])('names the script most letters of "%s" are in, the first letter’s on a tie', (word, mix) => {
    const set = fixtureSet({ w_fx0002: { primaryDefinition: `Який любить ${word}.` } });
    const refusals = checkContentSet(config, set, { today });
    expect(
      refusals.map(({ rule, message }) => [rule, /mixes (\w+ and \w+)/.exec(message)?.[1]]),
    ).toEqual([['mixed-script', mix]]);
  });
});

describe('parseRecord', () => {
  it('refuses a record its kind schema does not hold, naming the field', () => {
    expect(
      parseRecord('word', 'w_fx0002.json', record('w_fx0002', { rarity: 9, extra: 1 })),
    ).toEqual({
      ok: false,
      refusals: [
        expect.objectContaining({
          rule: 'schema',
          file: 'w_fx0002.json',
          entryId: 'w_fx0002',
          field: 'rarity',
        }),
        expect.objectContaining({ rule: 'schema', field: 'extra', message: 'Unknown field' }),
      ],
    });
  });
});

describe('checkWrite', () => {
  const current = fixtureSet();
  const dates = { today, editionDate: '2026-11-08' };
  const writeOf = (json: Json) => {
    const id = String(json['id']);
    return { kind: kindOf(id), id, fields: json };
  };
  const refusalsOf = (set: ContentSet, json: Json) =>
    checkWrite(config, set, writeOf(json), dates).refusals;
  const save = (json: Json) => refusalsOf(current, json);

  it('passes a valid edit of a record of the set', () => {
    expect(save(record('w_fx0002', { primaryDefinition: 'Який дуже любить говорити.' }))).toEqual(
      [],
    );
  });

  it('refuses a record or a label over its size, unread', () => {
    const unreadOf = (json: Json) => checkWrite(config, current, writeOf(json), dates);
    const limit = expect.objectContaining({ rule: 'limit', file: 'word/w_fx0002' }) as unknown;

    expect(unreadOf(record('w_fx0002', { history: 'а'.repeat(33_000) }))).toEqual({
      parsed: false,
      refusals: [limit],
    });
    expect(unreadOf(record('w_fx0002', { lemma: 'а'.repeat(501) }))).toEqual({
      parsed: false,
      refusals: [expect.objectContaining({ rule: 'limit', field: 'lemma' })],
    });
    expect(refusalsOf(current, record('w_fx0002', { lemma: 'а'.repeat(500) }))).not.toContainEqual(
      limit,
    );
    expect(save(record('w_fx0002', { history: 'а'.repeat(20_000) }))).not.toContainEqual(limit);
  });

  it('refuses a duplicate live Lemma', () => {
    expect(save(record('w_fx0002', { id: 'w_fx0009' }))).toEqual([
      expect.objectContaining({ rule: 'unique-lemma', file: 'word/w_fx0009', entryId: 'w_fx0009' }),
    ]);
  });

  describe('a Short Definition', () => {
    // 91 characters, over the 80 a Short Definition is written for.
    const long =
      'Який любить багато говорити, часто без потреби й не зважаючи на те, чи його хтось слухає.';
    const messagesOf = (changes: Json) =>
      save(record('w_fx0002', { primaryDefinition: long, ...changes })).map(
        ({ rule, field, message }) => [rule, field, message],
      );
    const refusal = (message: string) => ['short-definition', 'shortDefinition', message];

    it('passes on a Word whose primary Definition is over 80 characters, and is not demanded of one', () => {
      expect(messagesOf({ shortDefinition: 'Який любить багато говорити.' })).toEqual([]);
      expect(messagesOf({})).toEqual([]);
    });

    it('refuses one over 80 characters, and takes one of exactly 80', () => {
      expect(messagesOf({ shortDefinition: 'я'.repeat(80) })).toEqual([]);
      expect(messagesOf({ shortDefinition: 'я'.repeat(81) })).toEqual([
        refusal('Holds 81 characters: a Short Definition holds 80 or fewer'),
      ]);
    });

    it('refuses the text of the primary Definition, however its case, Stress marks and spaces are written', () => {
      const primary = `Який  любить ${'дуже '.repeat(11)}та говори\u0301ти.`;
      expect(
        messagesOf({
          primaryDefinition: primary,
          shortDefinition: `ЯКИЙ любить ${'дуже '.repeat(11)}та говорити.`,
        }),
      ).toEqual([refusal('Same text as the primary Definition: word it anew, shorter')]);
    });

    it("refuses one that holds the Word's own Lemma by the Edition's text comparison", () => {
      expect(messagesOf({ shortDefinition: 'Не мовчазний, а Балаку\u0301чий.' })).toEqual([
        refusal('Holds the Lemma "балакучий", which gives the answer away'),
      ]);
    });

    it('refuses one on a Word whose primary Definition is 80 characters or fewer', () => {
      expect(
        save(record('w_fx0002', { shortDefinition: 'Який любить говорити.' })).map(
          ({ rule, field, message }) => [rule, field, message],
        ),
      ).toEqual([
        refusal(
          'Not allowed: the primary Definition holds 28 characters, and only one over 80 has a Short Definition',
        ),
      ]);
    });
  });

  describe("a verb's aspect", () => {
    const verb = (changes: Json) =>
      record('w_fx0002', {
        lemma: 'балакати',
        stress: [3],
        partOfSpeech: 'verb',
        gender: undefined,
        ...changes,
      });
    const messagesOf = (changes: Json) =>
      save(verb(changes)).map(({ rule, field, message }) => [rule, field, message]);

    it('passes a verb of either aspect, or of both', () => {
      for (const aspect of ['perfective', 'imperfective', 'both'])
        expect(messagesOf({ aspect })).toEqual([]);
    });

    it('refuses a live verb without one, and not a Retired one', () => {
      expect(messagesOf({})).toEqual([
        ['word-aspect', 'aspect', 'Required for a verb: perfective, imperfective or both'],
      ]);
      expect(messagesOf({ retired: true })).toEqual([]);
    });
  });

  describe('a primary Definition', () => {
    const messagesOf = (primaryDefinition: string) =>
      save(record('w_fx0002', { primaryDefinition })).map(({ rule, field, message }) => [
        rule,
        field,
        message,
      ]);

    it("refuses one that holds the Word's own Lemma as a whole word, however it is written", () => {
      expect(messagesOf('Не мовчазний, а Балаку́чий-таки.')).toEqual([
        [
          'definition-lemma',
          'primaryDefinition',
          'Holds the Lemma "балакучий", which gives the answer away',
        ],
      ]);
    });

    it('takes a cognate that only begins with the Lemma', () => {
      expect(messagesOf('Не мовчазний, а балакучийший за всіх.')).toEqual([]);
      expect(messagesOf('Не мовчазний, а небалакучий')).toEqual([]);
    });

    it('finds the Lemma after a cognate that holds it', () => {
      expect(messagesOf('Не балакучийший за всіх, а балакучий.')).toHaveLength(1);
      expect(messagesOf('небалакучий балакучий')).toHaveLength(1);
    });
  });

  it('refuses a Stress off a vowel', () => {
    expect(save(record('w_fx0002', { stress: [0] }))).toEqual([
      expect.objectContaining({ rule: 'stress', entryId: 'w_fx0002', field: 'stress.0' }),
    ]);
  });

  it('refuses an unknown Category', () => {
    expect(save(record('w_fx0002', { categoryId: 'unknown' }))).toEqual([
      expect.objectContaining({ rule: 'word-category', entryId: 'w_fx0002', field: 'categoryId' }),
    ]);
  });

  it('refuses a Curated Collection pointing at a Retired Entry', () => {
    expect(save(record('cc_fx0001', { entryIds: ['w_fx0001', 'c_fx0003'] }))).toEqual([
      expect.objectContaining({
        rule: 'curated-collection-entry',
        entryId: 'cc_fx0001',
        field: 'entryIds.0',
      }),
    ]);
  });

  it('refuses a retire that leaves a Curated Collection naming a Retired Entry', () => {
    expect(save(record('w_fx0003', { retired: true }))).toEqual([
      expect.objectContaining({ rule: 'curated-collection-entry', entryId: 'cc_fx0001' }),
      expect.objectContaining({ rule: 'curated-collection-entry', entryId: 'cc_fx0002' }),
    ]);
  });

  it('passes a Retired Curated Collection naming a Retired Entry', () => {
    expect(
      save(record('cc_fx0001', { entryIds: ['w_fx0001', 'c_fx0003'], retired: true })),
    ).toEqual([]);
  });

  it('passes a retire of an Entry only Retired Curated Collections name', () => {
    const retiredCollections = fixtureSet({
      cc_fx0001: { retired: true },
      cc_fx0002: { retired: true },
    });
    expect(refusalsOf(retiredCollections, record('w_fx0003', { retired: true }))).toEqual([]);
  });

  it('refuses a bring-back of a Curated Collection naming a Retired Entry', () => {
    const retiredCollection = fixtureSet({
      cc_fx0001: { entryIds: ['w_fx0001', 'c_fx0003'], retired: true },
    });
    const bringBack = record('cc_fx0001', { entryIds: ['w_fx0001', 'c_fx0003'], retired: false });
    expect(refusalsOf(retiredCollection, bringBack)).toEqual([
      expect.objectContaining({
        rule: 'curated-collection-entry',
        entryId: 'cc_fx0001',
        field: 'entryIds.0',
      }),
    ]);
  });

  it('keeps refusals the set already had out of a save', () => {
    const broken = fixtureSet({ w_fx0003: { categoryId: 'unknown' } });
    const edit = record('w_fx0002', { primaryDefinition: 'Який дуже любить говорити.' });
    expect(refusalsOf(broken, edit)).toEqual([]);
  });

  it("publishes a Curated Collection given no date on the Edition's day", () => {
    const { publishedOn: _publishedOn, ...undated } = record('cc_fx0002');
    expect(checkWrite(config, current, writeOf(undated), dates)).toMatchObject({
      parsed: true,
      record: { entry: { publishedOn: '2026-11-08' } },
      refusals: [],
    });
  });
});

describe('checkWrite against the records a write has to do with', () => {
  const dates = { today, editionDate: '2026-11-08' };
  const writeOf = ({ id, ...fields }: Json) => ({
    kind: kindOf(String(id)),
    id: String(id),
    fields,
  });
  const bystander = (index: number, read: () => void) => {
    const word = parsed(
      record('w_fx0002', {
        id: `w_by${String(index).padStart(4, '0')}`,
        primaryDefinition: `Стороннє слово номер ${String(index)}.`,
      }),
    );
    if (word.kind !== 'word') throw new Error('not a Word');
    const { lemma } = word.entry;
    const entry = {
      ...word.entry,
      get lemma() {
        read();
        return lemma;
      },
    };
    return { ...word, entry };
  };

  it.each(['w_fx0002', 'c_fx0002', 'i_fx0001', 'r_fx0001', 't_fx0001', 'cc_fx0001'])(
    'runs no rule on the other Words of the set for a save of %s, so a big Batch stays quick',
    (id) => {
      let reads = 0;
      const others = Array.from({ length: 50 }, (_, index) => bystander(index, () => (reads += 1)));
      const set = fixtureSet({}, others);
      reads = 0;
      expect(checkWrite(config, set, writeOf(record(id)), dates)).toMatchObject({
        parsed: true,
        refusals: [],
      });
      expect(reads).toBe(0);
    },
  );

  it.each<readonly [name: string, id: string, changes: Json, rule: RuleName]>([
    ['an unknown Correction', 'w_fx0001', { correctionIds: ['c_nosuch'] }, 'word-correction'],
    [
      'an unknown replacing Word',
      'w_fx0001',
      { retired: true, replacedBy: 'w_nosuch' },
      'replaced-by',
    ],
    ['an unknown Entry', 'cc_fx0001', { entryIds: ['w_nosuch'] }, 'curated-collection-entry'],
  ])('refuses a save that names %s', (_, id, changes, rule) => {
    const { refusals } = checkWrite(config, fixtureSet(), writeOf(record(id, changes)), dates);
    expect(rules(refusals)).toContain(rule);
  });

  it('names the live Idiom of the same expression', () => {
    const { expression } = record('i_fx0001');
    const copy = record('i_fx0001', { id: 'i_fx0099', expression });
    const { refusals } = checkWrite(config, fixtureSet(), writeOf(copy), dates);
    expect(refusals).toMatchObject([{ rule: 'unique-expression', entryId: 'i_fx0099' }]);
  });
});

describe('checkWrites', () => {
  it('checks each write against the set with the writes before it that passed', () => {
    const seed = record('w_fx0002');
    const word = { ...seed, id: 'w_fx0010', lemma: `${String(seed['lemma'])}ок` };
    const writes = [
      { kind: 'word' as const, id: 'w_fx0010', fields: word },
      { kind: 'word' as const, id: 'w_fx0011', fields: { ...word, id: 'w_fx0011', stress: [0] } },
      { kind: 'word' as const, id: 'w_fx0012', fields: { ...word, id: 'w_fx0012' } },
    ];

    const checked = checkWrites(config, fixtureSet(), writes, {
      today,
      editionDate: '2026-11-08',
    });

    expect(checked.map(({ write, checked: { refusals } }) => [write.id, refusals])).toEqual([
      ['w_fx0010', []],
      ['w_fx0011', expect.arrayContaining([expect.objectContaining({ rule: 'stress' })])],
      ['w_fx0012', [expect.objectContaining({ rule: 'unique-lemma', entryId: 'w_fx0012' })]],
    ]);
  });
});

describe('plainText', () => {
  it('keeps an entity past the last code point as it is written', () => {
    expect(plainText('a &#x110000; b &#1114112; &#x441;')).toBe('a &#x110000; b &#1114112; с');
  });
});

describe('the Entry rules', () => {
  const check = (set: ContentSet, edition = config) => checkContentSet(edition, set, { today });
  const withRule = (rule: RuleName, refusals: readonly Refusal[]) =>
    refusals.filter((refusal) => refusal.rule === rule);
  const withTraits = (traits: Partial<typeof config.languageTraits>) => ({
    ...config,
    languageTraits: { ...config.languageTraits, ...traits },
  });

  it('names the file the id was first used in', () => {
    const copy = parsed(record('w_fx0002', { lemma: 'балакуча' }), 'x.json');
    expect(check(fixtureSet({}, [copy]))).toEqual([
      {
        rule: 'duplicate-id',
        file: 'x.json',
        entryId: 'w_fx0002',
        field: 'id',
        message: 'Duplicate id, already used in w_fx0002.json',
      },
    ]);
  });

  it('refuses a Word authored twice under one id as a duplicate id only', () => {
    const copy = parsed(record('w_fx0002'), 'x.json');
    expect(rules(check(fixtureSet({}, [copy])))).toEqual(['duplicate-id']);
  });

  it.each([
    [
      'балакучийß',
      '"ß" (U+00DF) is not a letter of the alphabet or punctuation the Edition allows',
    ],
    [
      'балакучи́й',
      'Holds the combining mark U+0301: mark Stress in the stress field and write every letter whole',
    ],
  ])('refuses the stray character of the Lemma "%s", naming it', (lemma, message) => {
    expect(withRule('stray-character', check(fixtureSet({ w_fx0002: { lemma } })))).toEqual([
      {
        rule: 'stray-character',
        file: 'w_fx0002.json',
        entryId: 'w_fx0002',
        field: 'lemma',
        message,
      },
    ]);
  });

  it('takes a letter written with two characters in a Lemma and an expression', () => {
    const letter = 'и̇';
    const edition = withTraits({ alphabet: [...config.languageTraits.alphabet, letter] });
    const set = fixtureSet({
      w_fx0002: { lemma: `балакуч${letter}й` },
      i_fx0001: { expression: `б${letter}ти байдики` },
    });
    expect(rules(check(set, edition))).not.toContain('stray-character');
  });

  it('names the live Word of the same Lemma and primary Definition', () => {
    const copy = parsed(record('w_fx0002', { id: 'w_fx0009' }));
    expect(check(fixtureSet({}, [copy]))).toEqual([
      {
        rule: 'unique-lemma',
        file: 'w_fx0009.json',
        entryId: 'w_fx0009',
        field: 'primaryDefinition',
        message:
          'Same Lemma and primary Definition as w_fx0002 in w_fx0002.json: author it once, or retire one of them',
      },
    ]);
  });

  it('tells a Word by its Lemma and its trimmed primary Definition', () => {
    expect(wordKey('слово', 'Одиниця мови. ')).toBe(wordKey('слово', 'Одиниця мови.'));
  });

  it('passes a Retired Word of the Lemma and primary Definition of a live one', () => {
    const copy = parsed(record('w_fx0002', { id: 'w_fx0009', retired: true }));
    expect(check(fixtureSet({}, [copy]))).toEqual([]);
  });

  it('names the unknown Word a Retired Word is replaced by, and passes a live and a Retired one', () => {
    const copy = (replacedBy: string, id = 'w_fx0009') =>
      parsed(record('w_fx0002', { id, retired: true, replacedBy }));
    expect(check(fixtureSet({}, [copy('w_zzzzzz')]))).toEqual([
      {
        rule: 'replaced-by',
        file: 'w_fx0009.json',
        entryId: 'w_fx0009',
        field: 'replacedBy',
        message: 'Unknown Word "w_zzzzzz"',
      },
    ]);
    expect(check(fixtureSet({}, [copy('w_fx0002')]))).toEqual([]);
    expect(check(fixtureSet({}, [copy('w_fx0002'), copy('w_fx0009', 'w_fx0010')]))).toEqual([]);
  });

  it.each([
    [
      { correctionIds: ['c_fx0002', 'c_zzzzzz'] },
      'word-correction',
      'correctionIds.1',
      'Unknown Correction "c_zzzzzz"',
    ],
    [{ categoryId: 'unknown' }, 'word-category', 'categoryId', 'Unknown Category "unknown"'],
    [
      { origin: 'latin' },
      'word-origin',
      'origin',
      'Unknown origin language "latin": the Edition\'s originLanguages list no such code',
    ],
    [{ stress: [] }, 'marks-stress', 'stress', 'Required: the Edition marks Stress'],
    [{ stress: [1, 2] }, 'stress', 'stress.1', 'Position 2 is "л", not a vowel'],
    [{ stress: [20] }, 'stress', 'stress.0', 'Position 20 is out of range for the 9-letter Lemma'],
  ])('refuses a Word with %j, naming the field', (changes, rule, field, message) => {
    expect(check(fixtureSet({ w_fx0002: changes }))).toEqual([
      { rule, file: 'w_fx0002.json', entryId: 'w_fx0002', field, message },
    ]);
  });

  it('names the Category that requires history, and passes a Word that has it', () => {
    const edition = { ...config, categoriesRequiringHistory: ['speech'] };
    const history = 'Тестова історія слова.';
    expect(check(fixtureSet({ w_fx0002: { history } }), edition)).toEqual([
      {
        rule: 'category-history',
        file: 'w_fx0003.json',
        entryId: 'w_fx0003',
        field: 'history',
        message: 'Required: Category "speech" requires history',
      },
    ]);
  });

  describe('a Word’s Subcategory', () => {
    const edition = {
      ...config,
      categories: config.categories.map((category) =>
        category.id === 'speech'
          ? { ...category, subcategories: [{ id: 'gossip', displayName: 'Плітки' }] }
          : { ...category, subcategories: [{ id: 'trees', displayName: 'Дерева' }] },
      ),
    };

    it('passes a Subcategory of the Word’s own Category, and a Word with none', () => {
      expect(check(fixtureSet({ w_fx0002: { subcategoryId: 'gossip' } }), edition)).toEqual([]);
      expect(check(fixtureSet({}), edition)).toEqual([]);
    });

    it.each([
      ['trees', 'Subcategory "trees" is not of the Category "speech"'],
      ['unknown', 'Subcategory "unknown" is not of the Category "speech"'],
    ])('refuses the Subcategory %s, naming the field', (subcategoryId, message) => {
      expect(check(fixtureSet({ w_fx0002: { subcategoryId } }), edition)).toEqual([
        {
          rule: 'subcategory',
          file: 'w_fx0002.json',
          entryId: 'w_fx0002',
          field: 'subcategoryId',
          message,
        },
      ]);
    });

    it('refuses a Subcategory where the Category has none', () => {
      expect(check(fixtureSet({ w_fx0002: { subcategoryId: 'gossip' } }))).toEqual([
        expect.objectContaining({ rule: 'subcategory', field: 'subcategoryId' }),
      ]);
    });
  });

  it('refuses a Stress mark and a wrong-stress Correction where the Edition marks no Stress', () => {
    const edition = withTraits({ stress: { marked: false } });
    const refusals = check(fixtureSet({ w_fx0002: { stress: [] } }), edition);
    expect(withRule('marks-stress', refusals)).toEqual([
      {
        rule: 'marks-stress',
        file: 'w_fx0001.json',
        entryId: 'w_fx0001',
        field: 'stress',
        message: 'Not allowed: the Edition does not mark Stress',
      },
      {
        rule: 'marks-stress',
        file: 'w_fx0003.json',
        entryId: 'w_fx0003',
        field: 'stress',
        message: 'Not allowed: the Edition does not mark Stress',
      },
      {
        rule: 'marks-stress',
        file: 'c_fx0005.json',
        entryId: 'c_fx0005',
        field: 'correctionType',
        message: 'Not allowed: the Edition does not mark Stress',
      },
    ]);
  });

  it('refuses the stray character of an expression, naming it', () => {
    expect(check(fixtureSet({ i_fx0001: { expression: 'бити байдики7' } }))).toEqual([
      {
        rule: 'stray-character',
        file: 'i_fx0001.json',
        entryId: 'i_fx0001',
        field: 'expression',
        message:
          '"7" (U+0037) is not a letter of the alphabet, punctuation or space the Edition allows',
      },
    ]);
  });

  it('names the live Idiom of the same expression, and passes a Retired one', () => {
    const copy = parsed(record('i_fx0001', { id: 'i_fx0009', expression: 'Бити байдики' }));
    const retired = parsed(record('i_fx0001', { id: 'i_fx0008', retired: true }));
    expect(check(fixtureSet({}, [copy, retired]))).toEqual([
      {
        rule: 'unique-expression',
        file: 'i_fx0009.json',
        entryId: 'i_fx0009',
        field: 'expression',
        message:
          'Same expression as i_fx0001 in i_fx0001.json: author it once, or retire one of them',
      },
    ]);
  });

  it('refuses an Idiom authored twice under one id as a duplicate id only', () => {
    const copy = parsed(record('i_fx0001'), 'x.json');
    expect(rules(check(fixtureSet({}, [copy])))).toEqual(['duplicate-id']);
  });

  it('names an unknown Correction Category', () => {
    expect(check(fixtureSet({ c_fx0004: { categoryId: 'unknown' } }))).toEqual([
      {
        rule: 'correction-category',
        file: 'c_fx0004.json',
        entryId: 'c_fx0004',
        field: 'categoryId',
        message: 'Unknown Category "unknown"',
      },
    ]);
  });

  it('refuses a Stress mark in each text of a Correction that is not a stress trap', () => {
    const marked = (text: string) => `${text}${STRESS_MARK}`;
    const { examplePair } = record('c_fx0001') as { examplePair: Record<string, string> };
    const set = fixtureSet({
      c_fx0001: {
        nonStandardForm: marked('всігда'),
        standardEquivalents: [marked('завжди')],
        explanation: marked('Тестове пояснення.'),
        examplePair: {
          nonStandard: marked(examplePair['nonStandard'] ?? ''),
          standard: marked(examplePair['standard'] ?? ''),
        },
      },
    });
    const message = 'Not allowed: only a wrong-stress Correction writes Stress marks';
    expect(withRule('wrong-stress', check(set))).toEqual(
      [
        'nonStandardForm',
        'standardEquivalents.0',
        'explanation',
        'examplePair.nonStandard',
        'examplePair.standard',
      ].map((field) => ({
        rule: 'wrong-stress',
        file: 'c_fx0001.json',
        entryId: 'c_fx0001',
        field,
        message,
      })),
    );
  });

  it('takes a non-standard sentence that marks its non-standard form and refuses one whose mark is unclosed', () => {
    const json = record('c_fx0001') as Json & { examplePair: Record<string, string> };
    const withNonStandard = (nonStandard: string) =>
      parseRecord('correction', 'c_fx0001.json', {
        ...json,
        examplePair: { ...json.examplePair, nonStandard },
      });

    expect(withNonStandard('Ми **приймаємо участь**.').ok).toBe(true);
    const refused = withNonStandard('Ми **приймаємо участь.');
    expect(refused.ok ? [] : refused.refusals).toEqual([
      expect.objectContaining({ rule: 'schema', field: 'examplePair.nonStandard' }),
    ]);
  });

  it('passes a stress trap whose explanation and example pair carry no Stress mark', () => {
    const set = fixtureSet({
      c_fx0005: {
        nonStandardForm: 'Черго́вий',
        explanation: 'Наголос падає на закінчення.',
        examplePair: {
          nonStandard: 'Сьогодні черговий Андрій.',
          standard: '**Сьогодні черговий Андрій**.',
        },
      },
    });
    expect(check(set)).toEqual([]);
  });

  it.each([
    [
      { nonStandardForm: 'черговий' },
      'nonStandardForm',
      'Required: a wrong-stress Correction writes a Stress mark in each form',
    ],
    [
      { nonStandardForm: 'черѓовий' },
      'nonStandardForm',
      'The Stress mark follows "г", not a vowel',
    ],
    [
      { standardEquivalents: ['́черговий'] },
      'standardEquivalents.0',
      'The Stress mark follows "", not a vowel',
    ],
    [
      { standardEquivalents: ['чергова́'] },
      'standardEquivalents.0',
      "A wrong-stress Correction's forms differ only in their Stress marks",
    ],
  ])('refuses a stress trap with %j, naming the field', (changes, field, message) => {
    expect(withRule('wrong-stress', check(fixtureSet({ c_fx0005: changes })))).toEqual([
      { rule: 'wrong-stress', file: 'c_fx0005.json', entryId: 'c_fx0005', field, message },
    ]);
  });

  const mixed = (definition: string) =>
    check(fixtureSet({ w_fx0002: { primaryDefinition: definition } })).map(({ field, message }) => [
      field,
      message,
    ]);

  it('refuses a one-letter word in another script than the words around it', () => {
    expect(mixed('Який любить i говорити.')).toEqual([
      [
        'primaryDefinition',
        'The word "i" stands in Latin between Cyrillic words ("i" U+0069): write each word in one script',
      ],
    ]);
  });

  it.each([
    'i любить говорити.',
    'Який любить i.',
    'Який любить i hello.',
    'Який hello говорити.',
    'Який 中文 говорити.',
    'X.',
  ])('passes the words of one script each in "%s"', (definition) => {
    expect(mixed(definition)).toEqual([]);
  });

  it('names the first letter of another script, past a combining mark and an unknown script', () => {
    expect(mixed('Який го́вoрит中.')).toEqual([
      [
        'primaryDefinition',
        'The word "го́вoрит中" mixes Cyrillic and Latin letters ("o" U+006F): write each word in one script',
      ],
    ]);
  });

  it('names the nested field of a mixed-script word, and leaves the etymology out', () => {
    const set = fixtureSet({
      w_fx0002: { examples: [{ text: 'Він гoворить.' }] },
      i_fx0001: { etymology: 'Від праслов. *světъ.' },
    });
    expect(check(set).map(({ entryId, field }) => [entryId, field])).toEqual([
      ['w_fx0002', 'examples.0.text'],
    ]);
  });
});

describe('the rules of the other records', () => {
  const check = (set: ContentSet) => checkContentSet(config, set, { today });
  const members = () => (record('r_fx0001') as { members: Json[] }).members;

  it('names an unknown Word and a Stress off a vowel in a Synonym Row', () => {
    const [first, second, ...rest] = members();
    const set = fixtureSet({
      r_fx0001: {
        dominant: { text: 'тихо', stress: [0, 20] },
        members: [first, { ...second, wordId: 'w_zzzzzz', stress: [0] }, ...rest],
      },
    });
    const refusal = (rule: RuleName, field: string, message: string) => ({
      rule,
      file: 'r_fx0001.json',
      entryId: 'r_fx0001',
      field,
      message,
    });
    expect(check(set)).toEqual([
      refusal('stress', 'dominant.stress.0', 'Position 0 is "т", not a vowel'),
      refusal('stress', 'dominant.stress.1', 'Position 20 is out of range for the 4-letter text'),
      refusal('synonym-row-word', 'members.1.wordId', 'Unknown Word "w_zzzzzz"'),
      refusal('stress', 'members.1.stress.0', 'Position 0 is "м", not a vowel'),
    ]);
  });

  it('names the member a Synonym Row already holds', () => {
    const all = members();
    const set = fixtureSet({
      r_fx0001: { members: [...all.slice(0, -1), { ...all[0], text: 'Глухо' }] },
    });
    expect(check(set)).toEqual([
      {
        rule: 'unique-synonym-text',
        file: 'r_fx0001.json',
        entryId: 'r_fx0001',
        field: 'members.6.text',
        message: 'Same text as members.0: a row names each word once',
      },
    ]);
  });

  it('names the answer a Game question already gives, and the exception already named', () => {
    const { gameQuestion } = record('t_fx0001') as {
      gameQuestion: Json & { wrongAnswers: string[] };
    };
    const [, ...rest] = gameQuestion.wrongAnswers;
    const set = fixtureSet({
      t_fx0001: {
        gameQuestion: { ...gameQuestion, wrongAnswers: ['він із походження', ...rest] },
        exceptions: { explanation: 'Слова поза правилом.', words: ['буряк', 'Буряк'] },
      },
    });
    expect(check(set)).toEqual([
      {
        rule: 'unique-tip-answers',
        file: 't_fx0001.json',
        entryId: 't_fx0001',
        field: 'gameQuestion.wrongAnswers.0',
        message: 'Same answer as rightAnswer: a Game question gives four different answers',
      },
      {
        rule: 'unique-tip-exceptions',
        file: 't_fx0001.json',
        entryId: 't_fx0001',
        field: 'exceptions.words.1',
        message:
          '"Буряк" is the standard form or an exception already: each exception is another word',
      },
    ]);
  });

  it('frees a literary use on 1 January of the 71st year after the death, in Kyiv', () => {
    const use = (authorDeathYear: number) => ({
      author: 'Автор',
      work: 'Твір',
      authorDeathYear,
      text: 'Текст.',
    });
    const set = fixtureSet({ c_fx0001: { literaryUses: [use(1955), use(1956)] } });
    expect(check(set)).toEqual([
      {
        rule: 'public-domain',
        file: 'c_fx0001.json',
        entryId: 'c_fx0001',
        field: 'literaryUses.1.authorDeathYear',
        message: 'Not in the public domain until 1 January 2027',
      },
    ]);
  });

  it('names a Curated Collection id used twice, an unknown Entry and a Retired one', () => {
    const copy = parsed(record('cc_fx0001', { entryIds: ['w_zzzzzz', 'w_fx0001'] }), 'x.json');
    const refusal = (rule: RuleName, field: string, message: string) => ({
      rule,
      file: 'x.json',
      entryId: 'cc_fx0001',
      field,
      message,
    });
    expect(check(fixtureSet({}, [copy]))).toEqual([
      refusal('duplicate-id', 'id', 'Duplicate Curated Collection id: also in cc_fx0001.json'),
      refusal('curated-collection-entry', 'entryIds.0', 'No Entry w_zzzzzz in this Edition'),
      refusal(
        'curated-collection-entry',
        'entryIds.1',
        'w_fx0001 is a Retired Entry: a Curated Collection names live Entries only',
      ),
    ]);
  });

  it('takes a Correction Category as a pictogram and names an unknown one', () => {
    const set = fixtureSet({
      cc_fx0001: { pictogram: 'work' },
      cc_fx0002: { pictogram: 'unknown' },
    });
    expect(check(set)).toEqual([
      {
        rule: 'curated-collection-pictogram',
        file: 'cc_fx0002.json',
        entryId: 'cc_fx0002',
        field: 'pictogram',
        message: 'The pictogram unknown is no Category or Correction Category of the Edition',
      },
    ]);
  });
});

describe('the crossword days', () => {
  const FILE = 'snapshot:crosswordDays';
  const check = (crosswordDays: readonly CrosswordDay[]) =>
    checkContentSet(config, fixtureSet({}, [], { crosswordDays }), { today });
  /** `count` days in a row from 2026-11-01, the word in the first and the last only. */
  const run = (count: number) =>
    Array.from({ length: count }, (_, i) =>
      day(dateAfter('2026-11-01', i), i === 0 || i === count - 1 ? ['w_fx0002'] : []),
    );

  it('takes a word back 20 days later and refuses it 19 days later, naming the day', () => {
    expect(check(run(21))).toEqual([]);
    expect(check(run(20))).toEqual([
      {
        rule: 'crossword-days-repeat',
        file: FILE,
        field: '19.words.0.entryId',
        message:
          'w_fx0002 is also in the day of 2026-11-01: a word comes back only 20 days or more later',
      },
    ]);
  });

  it('names the day a gap expects, and takes a word back past it', () => {
    const gap = [day('2026-11-01', ['w_fx0002']), day('2026-11-25', ['w_fx0002'])];
    expect(check(gap)).toEqual([
      {
        rule: 'crossword-days-gap',
        file: FILE,
        field: '1.date',
        message: 'Expected 2026-11-02, the day after the one before: the days run without a gap',
      },
    ]);
  });

  it('names the word no Word or Correction stands behind', () => {
    expect(
      check([day('2026-11-01', ['w_fx0002']), day('2026-11-02', ['w_fx0003', 'w_zzzzzz'])]),
    ).toEqual([
      {
        rule: 'crossword-day-entry',
        file: FILE,
        field: '1.words.1.entryId',
        message: 'No Word or Correction w_zzzzzz in the Edition',
      },
    ]);
  });
});

describe('checkWrite of every kind', () => {
  const current = fixtureSet();
  const save = (json: Json, set = current) => {
    const id = String(json['id']);
    return checkWrite(
      config,
      set,
      { kind: kindOf(id), id, fields: json },
      { today, editionDate: '2026-11-08' },
    ).refusals;
  };

  it.each(['c_fx0002', 'i_fx0001', 'r_fx0001', 't_fx0001'])('passes a valid save of %s', (id) => {
    expect(save(record(id))).toEqual([]);
  });

  it.each([
    ['c_fx0002', { categoryId: 'unknown' }, 'correction-category'],
    ['i_fx0001', { expression: 'бити байдики7' }, 'stray-character'],
    ['r_fx0001', { dominant: { text: 'тихо', stress: [0] } }, 'stress'],
    [
      't_fx0001',
      { exceptions: { explanation: 'Слова поза правилом.', words: ['буряк', 'Буряк'] } },
      'unique-tip-exceptions',
    ],
  ])('refuses a broken save of %s in its place in the set', (id, changes, rule) => {
    expect(rules(save(record(id, changes)))).toEqual([rule]);
  });

  it("keeps the saved record's own refusals, though the set already had them", () => {
    const broken = fixtureSet({ w_fx0002: { correctionIds: ['c_zzzzzz'] } });
    expect(rules(save(record('w_fx0002', { correctionIds: ['c_zzzzzz'] }), broken))).toEqual([
      'word-correction',
    ]);
  });

  it('keeps the refusals of other records the set already had out, and names the new ones', () => {
    const broken = fixtureSet({ cc_fx0002: { entryIds: ['c_fx0004', 'w_fx0003', 'w_zzzzzz'] } });
    expect(save(record('w_fx0003', { retired: true }), broken)).toEqual([
      expect.objectContaining({
        rule: 'curated-collection-entry',
        entryId: 'cc_fx0001',
        field: 'entryIds.0',
      }),
      expect.objectContaining({
        rule: 'curated-collection-entry',
        entryId: 'cc_fx0002',
        field: 'entryIds.1',
      }),
    ]);
  });

  describe('a Crossword day', () => {
    const days = [day('2026-11-10', ['w_fx0002']), day('2026-11-11', ['w_fx0003'])];
    const set = fixtureSet({}, [], { crosswordDays: days });
    // A saved day is parsed first, so it lies on a valid grid: the given words
    // on a frame of four, the rest filled with Corrections no day here holds.
    const frame = (date: string, entryIds: readonly string[]): CrosswordDay => ({
      date,
      words: [...entryIds, 'c_fx0003', 'c_fx0004', 'c_fx0005'].slice(0, 4).map((entryId, i) => ({
        entryId,
        answer: 'ааааа',
        clue: 'Підказка.',
        row: i === 1 ? 4 : 0,
        column: i === 3 ? 4 : 0,
        direction: i < 2 ? 'across' : 'down',
      })),
    });
    const writeDay = (into: ContentSet, saved: CrosswordDay, editionDate = '2026-11-08') =>
      checkWrite(
        config,
        into,
        { kind: 'crosswordDay', id: saved.date, fields: saved },
        { today: new Date(Date.UTC(2026, 10, 8, 23)), editionDate },
      ).refusals;
    const saveDay = (saved: CrosswordDay, editionDate?: string) =>
      writeDay(set, saved, editionDate);
    const refusal = (rule: RuleName, date: string, field: string, message: string) => ({
      rule,
      file: `crosswordDay/${date}`,
      field,
      message,
    });

    it('passes a day after the last, and an edit of a day to come', () => {
      expect(saveDay(frame('2026-11-12', ['c_fx0001']))).toEqual([]);
      expect(saveDay(frame('2026-11-11', ['w_fx0003', 'c_fx0001']))).toEqual([]);
    });

    it("refuses a day on or before the Edition's date, whatever the UTC date", () => {
      expect(saveDay(frame('2026-11-08', ['c_fx0001']))).toEqual([
        refusal(
          'crossword-days-immutable',
          '2026-11-08',
          'date',
          'The day of 2026-11-08 is published: a day on or before today never changes',
        ),
      ]);
      expect(rules(saveDay(frame('2026-11-09', ['c_fx0001']), '2026-11-09'))).toEqual([
        'crossword-days-immutable',
      ]);
    });

    it('names the day a gap expects on either side', () => {
      expect(saveDay(frame('2026-11-13', ['c_fx0001']))).toEqual([
        refusal(
          'crossword-days-gap',
          '2026-11-13',
          'date',
          'Expected 2026-11-12, the day after the one before: the days run without a gap',
        ),
      ]);
      expect(saveDay(frame('2026-11-09', ['c_fx0001']), '2026-11-08')).toEqual([]);
      const later = fixtureSet({}, [], { crosswordDays: [day('2026-11-12', ['w_fx0002'])] });
      expect(writeDay(later, frame('2026-11-10', ['c_fx0001']))).toEqual([
        refusal(
          'crossword-days-gap',
          '2026-11-10',
          'date',
          'Expected 2026-11-11, the day before the one after: the days run without a gap',
        ),
      ]);
    });

    it('names an unknown word and a word within 20 days of another day of it', () => {
      expect(saveDay(frame('2026-11-12', ['w_zzzzzz', 'w_fx0003', 'c_fx0001']))).toEqual([
        refusal(
          'crossword-day-entry',
          '2026-11-12',
          'words.0.entryId',
          'No Word or Correction w_zzzzzz in the Edition',
        ),
        refusal(
          'crossword-days-repeat',
          '2026-11-12',
          'words.1.entryId',
          'w_fx0003 is also in the day of 2026-11-11: a word comes back only 20 days or more apart',
        ),
      ]);
    });

    it('refuses a Retired word in a day to come', () => {
      const retired = fixtureSet({ c_fx0001: { retired: true } }, [], { crosswordDays: days });
      expect(writeDay(retired, frame('2026-11-12', ['c_fx0001']))).toEqual([
        refusal(
          'crossword-day-retired',
          '2026-11-12',
          'words.0.entryId',
          'c_fx0001 is Retired: a day to come holds no Retired Word or Correction',
        ),
      ]);
    });

    describe('a retire', () => {
      const retire = (id: string, into: ContentSet, editionDate = '2026-11-08') =>
        checkWrite(
          config,
          into,
          { kind: kindOf(id), id, fields: record(id, { retired: true }) },
          { today, editionDate },
        ).refusals;
      const spread = fixtureSet({}, [], {
        crosswordDays: [
          day('2026-11-07', ['c_fx0001']),
          day('2026-11-08', ['w_fx0003']),
          day('2026-11-09', ['w_fx0002']),
          ...Array.from({ length: 19 }, (_, i) => day(dateAfter('2026-11-10', i), [])),
          day('2026-11-29', ['c_fx0001']),
          day('2026-11-30', ['w_fx0003']),
        ],
      });

      it('lists every day after today that holds the Entry', () => {
        expect(retire('c_fx0001', spread)).toEqual([
          {
            rule: 'crossword-day-retired',
            file: 'correction/c_fx0001',
            entryId: 'c_fx0001',
            field: 'retired',
            message:
              'c_fx0001 stands in the Crossword days to come of 2026-11-29: give those days other words before it is Retired',
          },
        ]);
        expect(retire('c_fx0001', spread, '2026-11-06')).toEqual([
          expect.objectContaining({
            message:
              'c_fx0001 stands in the Crossword days to come of 2026-11-07, 2026-11-29: give those days other words before it is Retired',
          }),
        ]);
      });

      it('leaves the days on or before today as they were made', () => {
        expect(retire('c_fx0001', spread, '2026-11-29')).toEqual([]);
        expect(rules(retire('w_fx0002', spread, '2026-11-09'))).not.toContain(
          'crossword-day-retired',
        );
        expect(rules(retire('w_fx0003', spread, '2026-11-08'))).toContain('crossword-day-retired');
      });
    });

    it('takes a word back 20 days apart on either side, not 19', () => {
      const far = [
        day('2026-11-10', ['w_fx0002']),
        day('2026-11-11', ['w_fx0003']),
        ...Array.from({ length: 18 }, (_, i) => day(dateAfter('2026-11-12', i), [])),
        day('2026-11-30', ['c_fx0001']),
        day('2026-12-01', ['c_fx0002']),
      ];
      const farSet = fixtureSet({}, [], { crosswordDays: far });
      const saved = frame('2026-11-30', ['w_fx0002', 'w_fx0003']);
      const result = writeDay(farSet, saved);
      expect(result.map(({ field, message }) => [field, message.slice(0, 41)])).toEqual([
        ['words.1.entryId', 'w_fx0003 is also in the day of 2026-11-11'],
      ]);
      const back = frame('2026-11-11', ['c_fx0001', 'c_fx0002']);
      const resultBack = writeDay(farSet, back);
      expect(resultBack.map(({ field, message }) => [field, message.slice(0, 41)])).toEqual([
        ['words.0.entryId', 'c_fx0001 is also in the day of 2026-11-30'],
      ]);
    });
  });
});

describe('contentSetOf', () => {
  it('locates each record by its kind and id, and puts the crossword days in date order', () => {
    const set = fixtureSet();
    const entries = <T>(authored: readonly { entry: T }[]) => authored.map(({ entry }) => entry);
    const later = day('2026-11-02', ['w_fx0003']);
    const earlier = day('2026-11-01', ['w_fx0002']);
    const records = {
      word: entries(set.words),
      correction: entries(set.corrections),
      idiom: entries(set.idioms),
      synonymRow: entries(set.synonymRows),
      tip: entries(set.tips),
      curatedCollection: entries(set.curatedCollections),
      crosswordDay: [later, earlier],
    };
    const located = contentSetOf(records);
    expect(located.crosswordDays).toEqual([earlier, later]);
    expect(
      [
        located.words,
        located.corrections,
        located.idioms,
        located.synonymRows,
        located.tips,
        located.curatedCollections,
      ].map((authored) => authored[0]?.file),
    ).toEqual([
      'word/w_fx0001',
      'correction/c_fx0001',
      'idiom/i_fx0001',
      'synonymRow/r_fx0001',
      'tip/t_fx0001',
      'curatedCollection/cc_fx0001',
    ]);
    expect(located.words.map(({ entry }) => entry)).toEqual(records.word);
    expect(contentSetOf(records, (kind, id) => `${id}.${kind}`).tips[0]?.file).toBe('t_fx0001.tip');
  });
});

describe('checksumOf', () => {
  it('is the SHA-256 of the JSON with keys sorted and undefined fields left out', () => {
    const sha = (text: string) => `sha256:${createHash('sha256').update(text).digest('hex')}`;
    expect(checksumOf({ b: 1, a: [2, { d: undefined, c: 'x', ab: null }] })).toBe(
      sha('{"a":[2,{"ab":null,"c":"x"}],"b":1}'),
    );
    expect(checksumOf([1, 2])).not.toBe(checksumOf([2, 1]));
    expect(checksumOf({ c: 1, a: 2, d: 4, b: 3 })).toBe(sha('{"a":2,"b":3,"c":1,"d":4}'));
  });
});

describe('parseRecord without an id to name', () => {
  it.each([null, 'w_fx0002', { id: '' }, { id: 7 }, { lemma: 'слово' }])(
    'names no Entry for %j',
    (json) => {
      const result = parseRecord('word', 'x.json', json);
      expect(result.ok ? [] : result.refusals.map(({ entryId }) => entryId)).not.toEqual([]);
      expect(
        result.ok ? ['ok'] : result.refusals.filter((refusal) => 'entryId' in refusal),
      ).toEqual([]);
    },
  );

  it('names no field for the record itself, and the dotted path for a nested one', () => {
    const whole = parseRecord('word', 'x.json', null);
    expect(
      whole.ok
        ? []
        : whole.refusals.map(({ rule, file, entryId, field }) => ({ rule, file, entryId, field })),
    ).toEqual([{ rule: 'schema', file: 'x.json' }]);
    const result = parseRecord('word', 'x.json', record('w_fx0002', { sources: [{ title: 1 }] }));
    expect(result.ok ? [] : result.refusals.map(({ field }) => field)).toEqual(['sources.0.title']);
  });

  it('parses a Crossword day', () => {
    const word = (entryId: string, row: number, column: number, direction: 'across' | 'down') => ({
      entryId,
      answer: 'ааааа',
      clue: 'Підказка.',
      row,
      column,
      direction,
    });
    const frame = {
      date: '2026-11-01',
      words: [
        word('w_fx0002', 0, 0, 'across'),
        word('w_fx0003', 4, 0, 'across'),
        word('c_fx0001', 0, 0, 'down'),
        word('c_fx0002', 0, 4, 'down'),
      ],
    };
    const result = parseRecord('crosswordDay', 'd.json', frame);
    expect(result).toEqual({
      ok: true,
      record: { kind: 'crosswordDay', file: 'd.json', entry: frame },
    });
    expect(result.ok ? recordIdOf(result.record) : '').toBe('2026-11-01');
    expect(recordIdOf(parsed(record('w_fx0002')))).toBe('w_fx0002');
  });

  it('names no Entry for the refusals of a Crossword day', () => {
    const valid = day('2026-11-01', ['w_fx0002']);
    const result = parseRecord('crosswordDay', 'd.json', { ...valid, id: 'w_fx0002', date: 'x' });
    expect(result.ok ? ['ok'] : result.refusals.filter((refusal) => 'entryId' in refusal)).toEqual(
      [],
    );
  });
});

describe("a Correction's own Distractors and rarity", () => {
  const check = (set: ContentSet) => checkContentSet(config, set, { today });
  const refusalsOf = (rule: RuleName, changes: Json) =>
    check(fixtureSet({ c_fx0002: changes })).filter((refusal) => refusal.rule === rule);

  it('takes three wrong options, none a form of the Correction', () => {
    expect(
      refusalsOf('correction-distractor', {
        distractors: ['мовчазний', 'сором’язливий', 'похмурий'],
      }),
    ).toEqual([]);
  });

  it.each([
    ['its non-standard form', 'Разговорчивий'],
    ['a standard equivalent, whatever its case and Stress', 'Говірки́й'],
  ])('refuses %s, naming the Distractor', (_, distractor) => {
    expect(
      refusalsOf('correction-distractor', { distractors: ['мовчазний', distractor, 'похмурий'] }),
    ).toEqual([expect.objectContaining({ entryId: 'c_fx0002', field: 'distractors.1' })]);
  });

  it('refuses the standard form its standard sentence marks', () => {
    const { examplePair } = record('c_fx0002') as { examplePair: { standard: string } };
    const form = examplePair.standard.split('**')[1] ?? '';

    expect(
      refusalsOf('correction-distractor', { distractors: [form, 'мовчазний', 'похмурий'] }),
    ).toEqual([expect.objectContaining({ field: 'distractors.0' })]);
  });

  it('refuses Distractors on a stress trap', () => {
    const refusals = check(
      fixtureSet({ c_fx0005: { distractors: ['рядовий', 'черговий день', 'запасний'] } }),
    ).filter((refusal) => refusal.rule === 'correction-distractor');

    expect(refusals).toEqual([
      expect.objectContaining({ entryId: 'c_fx0005', field: 'distractors' }),
    ]);
  });

  it('refuses a new or edited Correction of rarity 1, and takes rarity 2 or a retire', () => {
    const dates = { today, editionDate: '2026-11-08' };
    const write = (changes: Json, id = 'c_fx0002') =>
      checkWrite(
        config,
        fixtureSet(),
        {
          kind: 'correction',
          id,
          fields: record('c_fx0002', { ...changes, id }),
        },
        dates,
      ).refusals.filter((refusal) => refusal.rule === 'correction-rarity');

    expect(write({ rarity: 1 })).toEqual([
      expect.objectContaining({ entryId: 'c_fx0002', field: 'rarity' }),
    ]);
    expect(write({ rarity: 1 }, 'c_fx0099')).toEqual([
      expect.objectContaining({ entryId: 'c_fx0099', field: 'rarity' }),
    ]);
    expect(write({ rarity: 2 })).toEqual([]);
    expect(write({ rarity: 1, retired: true })).toEqual([]);
  });

  it('still builds a set whose Corrections of rarity 1 were written before the rule', () => {
    expect(
      check(fixtureSet({ c_fx0002: { rarity: 1 } })).filter(
        (refusal) => refusal.rule === 'correction-rarity',
      ),
    ).toEqual([]);
  });

  describe('a Distractor pool (ADR 0232)', () => {
    const dates = { today, editionDate: '2026-11-08' };
    const letters = ['a', 'b', 'c', 'd', 'e', 'f'];
    const live = letters.map((letter) => `w_more${letter}`);
    /** Six more Words, copies of a fixture Word with their own id and Lemma; the first Retired if asked. */
    const moreWords = (firstRetired = false) =>
      letters.map((letter, index) =>
        parsed(
          record('w_fx0002', {
            id: `w_more${letter}`,
            lemma: `слово${letter}`,
            retired: firstRetired && index === 0,
          }),
        ),
      );
    const more = moreWords();
    const write = (id: string, distractorIds: readonly string[], set = fixtureSet({}, more)) =>
      checkWrite(
        config,
        set,
        { kind: id.startsWith('w_') ? 'word' : 'idiom', id, fields: record(id, { distractorIds }) },
        dates,
      ).refusals.filter((refusal) => refusal.rule === 'distractor-pool');

    it('takes a pool of live Entries of the kind', () => {
      expect(write('w_fx0002', live)).toEqual([]);
    });

    it('refuses an id that is missing, Retired or of another kind', () => {
      const [, ...five] = live;

      expect(write('w_fx0002', [...five, 'w_nothing'])).toEqual([
        expect.objectContaining({ entryId: 'w_fx0002', field: 'distractorIds.5' }),
      ]);
      expect(write('w_fx0002', [...five, 'w_fx0001'])).toEqual([
        expect.objectContaining({ entryId: 'w_fx0002', field: 'distractorIds.5' }),
      ]);
      expect(write('i_fx0001', ['i_fx0002', 'i_x1', 'i_x2', 'i_x3', 'i_x4', 'i_x5'])).toHaveLength(
        5,
      );
    });

    it('keeps a pool whose Entry was Retired after it was written', () => {
      const pooled = fixtureSet({ w_fx0002: { distractorIds: live } }, more);
      const retiredSince = fixtureSet({ w_fx0002: { distractorIds: live } }, moreWords(true));

      expect(write('w_fx0002', live, pooled)).toEqual([]);
      expect(write('w_fx0002', live, retiredSince)).toEqual([]);
      expect(check(retiredSince).filter((refusal) => refusal.rule === 'distractor-pool')).toEqual(
        [],
      );
    });
  });
});

describe("the day an Entry's wrong options were checked (ADR 0232)", () => {
  const dates = { today, editionDate: '2026-11-08' };
  const checkedOn = '2026-12-11';
  const checked = fixtureSet({
    w_fx0002: { distractorsCheckedOn: checkedOn },
    i_fx0001: { distractorsCheckedOn: checkedOn },
    c_fx0001: { distractorsCheckedOn: checkedOn },
  });
  /** The day the written record keeps once `changes` are written over the checked one. */
  const dayAfter = (id: string, changes: Json, set = checked) => {
    const written = checkWrite(
      config,
      set,
      { kind: kindOf(id), id, fields: record(id, { distractorsCheckedOn: checkedOn, ...changes }) },
      dates,
    );
    if (!written.parsed) throw new Error(JSON.stringify(written.refusals));
    const { record: saved } = written;
    if (saved.kind !== 'word' && saved.kind !== 'idiom' && saved.kind !== 'correction') {
      throw new Error(`no checked day on a ${saved.kind}`);
    }
    return saved.entry.distractorsCheckedOn;
  };

  it('drops when a write changes what the check read and keeps the day it had', () => {
    expect(dayAfter('w_fx0002', { lemma: 'інше' })).toBeUndefined();
    expect(dayAfter('w_fx0002', { primaryDefinition: 'Зовсім інше значення.' })).toBeUndefined();
    expect(dayAfter('w_fx0002', { extraDefinitions: ['Ще одне значення.'] })).toBeUndefined();
    expect(dayAfter('i_fx0001', { expression: 'інший вираз' })).toBeUndefined();
    expect(dayAfter('i_fx0001', { primaryDefinition: 'Зовсім інше значення.' })).toBeUndefined();
    expect(dayAfter('c_fx0001', { standardEquivalents: ['інша форма'] })).toBeUndefined();
  });

  it('stays when a write leaves what the check read as it was', () => {
    expect(dayAfter('w_fx0002', {})).toBe(checkedOn);
    expect(dayAfter('w_fx0002', { etymology: 'Нова етимологія.' })).toBe(checkedOn);
    expect(dayAfter('i_fx0001', { etymology: 'Нова етимологія.' })).toBe(checkedOn);
    expect(dayAfter('c_fx0001', { explanation: 'Нове пояснення.' })).toBe(checkedOn);
  });

  it('stays when the write brings a check of its own, a new day or one the saved record lacked', () => {
    expect(dayAfter('w_fx0002', { lemma: 'інше', distractorsCheckedOn: '2026-12-12' })).toBe(
      '2026-12-12',
    );
    expect(dayAfter('w_fx0002', { lemma: 'інше' }, fixtureSet())).toBe(checkedOn);
  });
});

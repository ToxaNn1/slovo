import { describe, expect, it } from 'vitest';

import type { FeatureSwitch } from '@slovo/contracts';

import { createSearch, withNoResultEvent, type Search, type SearchResults } from './search';
import { createTextComparison } from '../text/text-comparison';
import { createMemoryContentPort } from '../testing';
import { correction, idiom, settle, synonymRow, tip, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

/** An Ukrainian-like Edition: Search on, ґ read as г and ё as е. */
const edition = (off: readonly FeatureSwitch[] = []) => ({
  isFeatureEnabled: (feature: FeatureSwitch) => !off.includes(feature),
  languageTraits: { apostrophes: ['ʼ', "'", '’'], sortLocale: 'uk' },
  searchLetters: { ґ: 'г', ё: 'е' },
});

async function searchOver(
  pack: Parameters<typeof createMemoryContentPort>[0],
  { hidden = [], off = [] }: { hidden?: readonly string[]; off?: readonly FeatureSwitch[] } = {},
) {
  const records = new Map(
    hidden.map((id) => [`hidden.${id}`, JSON.stringify('2026-10-20T10:00:00.000Z')]),
  );
  return createSearch({
    content: createMemoryContentPort(pack),
    edition: edition(off),
    comparison: createTextComparison(edition(off)),
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
  });
}

const lemmasOf = async (search: Awaited<ReturnType<typeof searchOver>>, query: string) =>
  (await search.search(query)).words.map(({ lemma }) => lemma);

describe('Search over Word Lemmas', () => {
  const words = [
    word('w_quiet', { lemma: 'сумирний' }),
    word('w_phrase', { lemma: 'на сумирному' }),
    word('w_middle', { lemma: 'насумирний' }),
    word('w_other', { lemma: 'ґречний' }),
  ];

  it('finds a Lemma whose first or a later word starts with the query', async () => {
    const search = await searchOver({ words });

    expect(await lemmasOf(search, 'сум')).toEqual(['на сумирному', 'сумирний']);
  });

  it('gives nothing for a query of one character, however it is padded', async () => {
    const search = await searchOver({ words });

    expect(await lemmasOf(search, 'су')).toEqual(['на сумирному', 'сумирний']);
    expect(await lemmasOf(search, 'с')).toEqual([]);
    expect(await lemmasOf(search, ' с ')).toEqual([]);
    expect(await lemmasOf(search, 'с́')).toEqual([]);
  });

  it('finds from 2 characters, ignoring case, Stress marks and г or ґ', async () => {
    const search = await searchOver({ words });

    expect(await lemmasOf(search, 'СУ')).toEqual(['на сумирному', 'сумирний']);
    expect(await lemmasOf(search, 'су́м')).toEqual(['на сумирному', 'сумирний']);
    expect(await lemmasOf(search, 'гре')).toEqual(['ґречний']);
  });

  it('puts an exact match first, then the rest in the Edition’s alphabet', async () => {
    const search = await searchOver({
      words: [
        word('w_long', { lemma: 'ґава' }),
        word('w_g', { lemma: 'гав' }),
        word('w_exact', { lemma: 'га' }),
        word('w_ye', { lemma: 'гає' }),
        word('w_e', { lemma: 'гад' }),
        word('w_phrase', { lemma: 'а гаття' }),
      ],
    });

    expect(await lemmasOf(search, 'га')).toEqual(['га', 'а гаття', 'гав', 'гад', 'гає', 'ґава']);
  });

  it('gives at most 50 Words', async () => {
    const many = Array.from({ length: 60 }, (_, index) =>
      word(`w_${String(index).padStart(2, '0')}`, {
        lemma: `слово${String(59 - index).padStart(2, '0')}`,
      }),
    );
    const search = await searchOver({ words: many });

    const found = await lemmasOf(search, 'слово');
    expect(found).toHaveLength(50);
    expect(found[0]).toBe('слово00');
    expect(found.at(-1)).toBe('слово49');
  });

  it('leaves out Hidden and Retired Words', async () => {
    const search = await searchOver(
      {
        words: [
          word('w_live', { lemma: 'сумирний' }),
          word('w_hidden', { lemma: 'сумовитий' }),
          word('w_retired', { lemma: 'сумний', retired: true }),
        ],
      },
      { hidden: ['w_hidden'] },
    );

    expect(await lemmasOf(search, 'сум')).toEqual(['сумирний']);
  });

  it('finds a Word out of the Mix and outside the Rarity Range', async () => {
    const records = new Map([
      ['mix.categories.nature', JSON.stringify(false)],
      ['settings.rarityRange', JSON.stringify({ from: 1, to: 1 })],
    ]);
    const search = createSearch({
      content: createMemoryContentPort({
        categories: [
          { id: 'speech', displayName: 'Мова', description: 'Мова.', tone: 'loud' },
          { id: 'nature', displayName: 'Природа', description: 'Природа.', tone: 'loud' },
        ],
        words: [word('w_nature', { lemma: 'сумирний', categoryId: 'nature', rarity: 5 })],
      }),
      edition: edition(),
      comparison: createTextComparison(edition()),
      userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    });

    expect(await lemmasOf(search, 'сум')).toEqual(['сумирний']);
  });

  it('finds nothing while the Edition turns Search off', async () => {
    const on = await searchOver({ words });
    const off = await searchOver({ words }, { off: ['search'] });

    expect(await lemmasOf(on, 'сум')).toEqual(['на сумирному', 'сумирний']);
    expect(await lemmasOf(off, 'сум')).toEqual([]);
  });
});

/** The visible text of each Entry found, group by group. */
const groupsOf = async (search: Awaited<ReturnType<typeof searchOver>>, query: string) => {
  const found = await search.search(query);
  return {
    words: found.words.map(({ lemma }) => lemma),
    corrections: found.corrections.map(({ nonStandardForm }) => nonStandardForm),
    idioms: found.idioms.map(({ expression }) => expression),
    synonymRows: found.synonymRows.map(({ dominant }) => dominant.text),
    tips: found.tips.map(({ title }) => title),
  };
};

const NO_GROUPS = { words: [], corrections: [], idioms: [], synonymRows: [], tips: [] };

describe('Search over every kind of Entry', () => {
  const pack = {
    words: [word('w_cheer', { lemma: 'бадьорий' })],
    corrections: [
      correction('c_take', {
        nonStandardForm: 'бажаючий',
        standardEquivalents: ['охочий', 'той, хто бажає'],
      }),
    ],
    idioms: [idiom('i_crow', { expression: 'бити байдики' })],
    synonymRows: [
      synonymRow('s_brave', {
        dominant: { text: 'сміливий', stress: [2] },
        members: ['відважний', 'хоробрий', 'безстрашний', 'бравий', 'бадьористий'].map((text) => ({
          text,
          stress: [0],
        })),
      }),
    ],
    tips: [tip('t_ba', { title: 'Бажано чи бажаніше?' })],
  };

  it('puts a match of each kind in its own group', async () => {
    const search = await searchOver(pack);

    expect(await groupsOf(search, 'ба')).toEqual({
      words: ['бадьорий'],
      corrections: ['бажаючий'],
      idioms: ['бити байдики'],
      synonymRows: ['сміливий'],
      tips: ['Бажано чи бажаніше?'],
    });
  });

  it('finds a Correction by its non-standard form or by any standard one', async () => {
    const search = await searchOver(pack);

    expect((await groupsOf(search, 'бажаю')).corrections).toEqual(['бажаючий']);
    expect((await groupsOf(search, 'охоч')).corrections).toEqual(['бажаючий']);
    expect((await groupsOf(search, 'хто')).corrections).toEqual(['бажаючий']);
  });

  it('finds a Synonym Row by its dominant or by a member', async () => {
    const search = await searchOver(pack);

    expect((await groupsOf(search, 'сміл')).synonymRows).toEqual(['сміливий']);
    expect((await groupsOf(search, 'хороб')).synonymRows).toEqual(['сміливий']);
  });

  it('finds a word after a quote, a bracket or a hyphen by its own start', async () => {
    const search = await searchOver({
      idioms: [idiom('i_stump', { expression: 'через пень-колоду' })],
      tips: [tip('t_greet', { title: 'Вітаємося: «Добрий день!»' })],
    });

    expect((await groupsOf(search, 'колод')).idioms).toEqual(['через пень-колоду']);
    expect((await groupsOf(search, 'пень-кол')).idioms).toEqual(['через пень-колоду']);
    expect((await groupsOf(search, 'добр')).tips).toEqual(['Вітаємося: «Добрий день!»']);
  });

  it('puts an Entry with an exact text first, then the rest in the Edition’s alphabet', async () => {
    const search = await searchOver({
      corrections: [
        correction('c_long', { nonStandardForm: 'ґава', standardEquivalents: ['ворона'] }),
        correction('c_b', { nonStandardForm: 'брати участь', standardEquivalents: ['гав'] }),
        correction('c_exact', { nonStandardForm: 'ясно', standardEquivalents: ['га'] }),
      ],
    });

    expect((await groupsOf(search, 'га')).corrections).toEqual(['ясно', 'брати участь', 'ґава']);
  });

  it('gives at most 50 Entries a group', async () => {
    const search = await searchOver({
      tips: Array.from({ length: 60 }, (_, index) =>
        tip(`t_${String(index)}`, { title: `порада ${String(index).padStart(2, '0')}` }),
      ),
    });

    expect((await groupsOf(search, 'пор')).tips).toHaveLength(50);
  });

  it('leaves out Hidden and Retired Entries of every kind', async () => {
    const search = await searchOver(
      {
        corrections: [
          correction('c_hidden', { nonStandardForm: 'бажаючий' }),
          correction('c_retired', { nonStandardForm: 'бажаний', retired: true }),
          correction('c_live', { nonStandardForm: 'бакалійний' }),
        ],
        idioms: [
          idiom('i_retired', { expression: 'бити байдики', retired: true }),
          idiom('i_live', { expression: 'бачити наскрізь' }),
        ],
        synonymRows: [
          synonymRow('s_hidden', { dominant: { text: 'бравий', stress: [2] } }),
          synonymRow('s_live', { dominant: { text: 'бравурний', stress: [2] } }),
        ],
        tips: [
          tip('t_retired', { title: 'Бажано', retired: true }),
          tip('t_live', { title: 'Багато чи багатьох?' }),
        ],
      },
      { hidden: ['c_hidden', 's_hidden'] },
    );

    expect(await groupsOf(search, 'ба')).toEqual({
      ...NO_GROUPS,
      corrections: ['бакалійний'],
      idioms: ['бачити наскрізь'],
      tips: ['Багато чи багатьох?'],
    });
    expect(await groupsOf(search, 'бр')).toEqual({ ...NO_GROUPS, synonymRows: ['бравурний'] });
  });

  it('leaves out the place-name Idioms while the Edition turns place names off', async () => {
    const search = await searchOver(
      {
        idioms: [
          idiom('i_saying', { expression: 'бити байдики' }),
          idiom('i_place', { expression: 'Бар', idiomType: 'placeName' }),
        ],
      },
      { off: ['placeNames'] },
    );

    expect((await groupsOf(search, 'ба')).idioms).toEqual(['бити байдики']);
  });

  it('gives no group for a kind the Edition turns off', async () => {
    const search = await searchOver(pack, {
      off: ['corrections', 'idioms', 'synonymRows', 'tips'],
    });

    expect(await groupsOf(search, 'ба')).toEqual({ ...NO_GROUPS, words: ['бадьорий'] });
  });

  it('finds nothing of any kind while the Edition turns Search off', async () => {
    const search = await searchOver(pack, { off: ['search'] });

    expect(await groupsOf(search, 'ба')).toEqual(NO_GROUPS);
  });
});

describe('Search by meaning («За значенням»)', () => {
  const byMeaningOf = async (search: Awaited<ReturnType<typeof searchOver>>, query: string) =>
    (await search.search(query)).byMeaning.map((entry) =>
      entry.kind === 'word' ? entry.lemma : entry.dominant.text,
    );

  const pack = {
    words: [
      word('w_quiet', { lemma: 'сумирний', primaryDefinition: 'Тихий, спокійний, лагідний.' }),
      word('w_still', {
        lemma: 'безгомінний',
        primaryDefinition: 'Без гомону.',
        extraDefinitions: ['Дуже тихий; мовчазний.'],
      }),
      word('w_loud', { lemma: 'гучний', primaryDefinition: 'Голосний.' }),
    ],
    synonymRows: [
      synonymRow('s_quiet', {
        dominant: { text: 'тихий', stress: [1] },
        meaning: 'Який не шумить.',
        members: ['безшумний', 'нечутний', 'сумирний', 'мовчазний', 'приглушений'].map((text) => ({
          text,
          stress: [0],
        })),
      }),
      synonymRow('s_go', {
        dominant: { text: 'іти', stress: [1] },
        meaning: 'Рухатися кроками.',
        members: ['простувати', 'чимчикувати', 'шкандибати', 'плентатися', 'дибати'].map(
          (text) => ({ text, stress: [0], shadeNote: 'тихо' }),
        ),
      }),
    ],
  };

  it('gives no group for a query of 2 characters', async () => {
    const search = await searchOver(pack);

    expect(await byMeaningOf(search, 'ти')).toEqual([]);
    expect(await byMeaningOf(search, ' ти́ ')).toEqual([]);
  });

  it('lists the Words whose primary or further Definition contains the query, anywhere in it', async () => {
    const search = await searchOver({ words: pack.words });

    expect(await byMeaningOf(search, 'ТИХ')).toEqual(['сумирний', 'безгомінний']);
    expect(await byMeaningOf(search, 'покій')).toEqual(['сумирний']);
  });

  it('lists the Synonym Rows whose meaning, dominant, members or notes contain the query', async () => {
    const search = await searchOver({ synonymRows: pack.synonymRows });

    expect(await byMeaningOf(search, 'шумит')).toEqual(['тихий']);
    expect(await byMeaningOf(search, 'чутн')).toEqual(['тихий']);
    expect(await byMeaningOf(search, 'тих')).toEqual(['іти']);
  });

  it('leaves out an Entry its kind’s group lists already, so each Entry shows once', async () => {
    const search = await searchOver(pack);
    const results = await search.search('тих');

    expect(results.synonymRows.map(({ id }) => id)).toEqual(['s_quiet']);
    expect(results.byMeaning.map(({ id }) => id)).not.toContain('s_quiet');
    expect(await byMeaningOf(search, 'шумит')).toEqual(['тихий']);
  });

  it('lists Words and Synonym Rows together, ranked as one list', async () => {
    const search = await searchOver(pack);

    expect(await byMeaningOf(search, 'тих')).toEqual(['сумирний', 'іти', 'безгомінний']);
  });

  // App pass 06.12: «кільце» put «напе́рсток» first, though its Definition has no «кільце».
  it('lists the whole word first, then a word that starts with it, then the query inside a word, the start of a Definition first', async () => {
    const search = await searchOver({
      words: [
        word('w_ring', { lemma: 'обруч', primaryDefinition: 'Кільце з дерева чи металу.' }),
        word('w_thimble', {
          lemma: 'наперсток',
          primaryDefinition: 'Ковпачок з кільцевими рубцями.',
        }),
        word('w_halo', { lemma: 'ореол', primaryDefinition: 'Світле півкільце довкола.' }),
        word('w_link', { lemma: 'ланка', primaryDefinition: 'Одне кільце ланцюга.' }),
      ],
    });

    expect(await byMeaningOf(search, 'кільце')).toEqual(['обруч', 'ланка', 'наперсток', 'ореол']);
  });

  // App pass 06.12 item 40: «кільце» put «напе́рсток» (its 3rd sense) above «обруч».
  it('lists a match in the first Definition above one in a later Definition, the start first', async () => {
    const search = await searchOver({
      words: [
        word('w_thimble', {
          lemma: 'наперсток',
          primaryDefinition: 'Ковпачок, що надівають на палець під час шиття.',
          extraDefinitions: ['Дуже мала кількість чого-небудь.', 'Металеве кільце в техніці.'],
        }),
        word('w_ring', { lemma: 'обруч', primaryDefinition: 'Кільце з дерева чи металу.' }),
        word('w_round', { lemma: 'окілля', primaryDefinition: 'Кільце навколо чого-небудь.' }),
        word('w_link', { lemma: 'ланка', primaryDefinition: 'Одне кільце ланцюга.' }),
        word('w_band', {
          lemma: 'бандаж',
          primaryDefinition: 'Пов’язка.',
          extraDefinitions: ['Кільце на колесі.'],
        }),
      ],
    });

    expect(await byMeaningOf(search, 'кільце')).toEqual([
      'обруч',
      'окілля',
      'ланка',
      'бандаж',
      'наперсток',
    ]);
  });

  it('gives at most 50', async () => {
    const search = await searchOver({
      words: Array.from({ length: 60 }, (_, index) =>
        word(`w_${String(index)}`, { primaryDefinition: 'Тихий.' }),
      ),
    });

    expect(await byMeaningOf(search, 'тих')).toHaveLength(50);
  });

  it('leaves out Hidden and Retired Words and Synonym Rows', async () => {
    const search = await searchOver(
      {
        words: [
          word('w_hidden', { primaryDefinition: 'Тихий.' }),
          word('w_retired', { primaryDefinition: 'Тихий.', retired: true }),
          word('w_live', { lemma: 'сумирний', primaryDefinition: 'Тихий.' }),
        ],
        synonymRows: [
          synonymRow('s_hidden', { meaning: 'Тихий.' }),
          synonymRow('s_retired', { meaning: 'Тихий.', retired: true }),
          synonymRow('s_live', { dominant: { text: 'спокійний', stress: [1] }, meaning: 'Тихий.' }),
        ],
      },
      { hidden: ['w_hidden', 's_hidden'] },
    );

    expect(await byMeaningOf(search, 'тих')).toEqual(['спокійний', 'сумирний']);
  });

  it('leaves out Synonym Rows while the Edition turns them off, and all while Search is off', async () => {
    expect(await byMeaningOf(await searchOver(pack, { off: ['synonymRows'] }), 'тих')).toEqual([
      'сумирний',
      'безгомінний',
    ]);
    expect(await byMeaningOf(await searchOver(pack, { off: ['search'] }), 'тих')).toEqual([]);
  });
});

describe('Search of a query typed in the Latin keyboard layout', () => {
  const latin = {
    ...edition(),
    languageTraits: {
      apostrophes: ['ʼ'],
      sortLocale: 'uk',
      latinKeys: { j: 'о', ',': 'б', h: 'р', e: 'у', x: 'ч', c: 'с' },
    },
  };
  const searchOverLatin = async (lemmas: readonly string[]) =>
    createSearch({
      content: createMemoryContentPort({
        words: lemmas.map((lemma, index) => word(`w_${String(index)}`, { lemma })),
      }),
      edition: latin,
      comparison: createTextComparison(latin),
      userState: await openUserState({ port: createMemoryUserStatePort() }),
    });

  // App pass 06.12: «j,hex», «обруч» typed on the English layout, found nothing.
  it('reads a query that finds nothing again as typed in the Edition’s own layout', async () => {
    const search = await searchOverLatin(['обруч', 'обрус']);

    expect(await lemmasOf(search, 'j,hex')).toEqual(['обруч']);
    expect(await lemmasOf(search, 'J,H')).toEqual(['обрус', 'обруч']);
  });

  it('keeps what the query finds as typed, and reads nothing again without the Edition’s keys', async () => {
    expect(await lemmasOf(await searchOverLatin(['jc', 'ос']), 'jc')).toEqual(['jc']);
    expect(
      await lemmasOf(await searchOver({ words: [word('w_1', { lemma: 'обруч' })] }), 'j,hex'),
    ).toEqual([]);
  });
});

describe('Search over the words of a text', () => {
  it('reads an apostrophe as part of the word, so no word starts after it', async () => {
    // The plain apostrophe first, as an Edition may list it: it is no letter.
    const plain = {
      ...edition(),
      languageTraits: { apostrophes: ["'", 'ʼ'], sortLocale: 'uk' },
    };
    const search = createSearch({
      content: createMemoryContentPort({ words: [word('w_five', { lemma: "п'ятірня" })] }),
      edition: plain,
      comparison: createTextComparison(plain),
      userState: await openUserState({ port: createMemoryUserStatePort() }),
    });

    expect(await lemmasOf(search, 'ятір')).toEqual([]);
    expect(await lemmasOf(search, "п'ят")).toEqual(["п'ятірня"]);
  });

  it('reads the Language Pack again after a read that failed', async () => {
    const memory = createMemoryContentPort({ words: [word('w_quiet', { lemma: 'сумирний' })] });
    let failures = 1;
    const search = createSearch({
      content: {
        listIds: (kind) => memory.listIds(kind),
        getEntries: (ids) => memory.getEntries(ids),
        listWords: () => {
          if (failures === 0) return memory.listWords();
          failures -= 1;
          return Promise.reject(new Error('offline'));
        },
      },
      edition: edition(),
      comparison: createTextComparison(edition()),
      userState: await openUserState({ port: createMemoryUserStatePort() }),
    });

    await expect(search.search('сум')).rejects.toThrow('offline');
    expect(await lemmasOf(search, 'сум')).toEqual(['сумирний']);
  });
});

describe('The searchNoResult event', () => {
  const NONE: SearchResults = {
    words: [],
    corrections: [],
    idioms: [],
    synonymRows: [],
    tips: [],
    byMeaning: [],
    ownWords: [],
  };
  const pack = {
    word: word('w_quiet', { lemma: 'сумирний' }),
    correction: correction('c_take'),
    idiom: idiom('i_crow'),
    synonymRow: synonymRow('s_brave'),
    tip: tip('t_ba'),
  };

  function trackedOver(results: SearchResults, answers = true, answersByMeaning = answers) {
    const events: unknown[] = [];
    const inner: Search = {
      answers: () => answers,
      answersByMeaning: () => answersByMeaning,
      search: () => Promise.resolve(results),
      wordOf: () => Promise.resolve(undefined),
      prepare: () => undefined,
    };
    const search = withNoResultEvent(inner, {
      track: (event, properties) => {
        events.push([event, properties]);
        return Promise.resolve();
      },
    });
    return { search, events };
  }

  it('goes with the length of the query without the spaces at its ends', async () => {
    const { search, events } = trackedOver(NONE);

    await search.search('  ябз ');

    expect(events).toEqual([['searchNoResult', { queryLength: 3 }]]);
  });

  it('goes for no query Search does not answer', async () => {
    const { search, events } = trackedOver(NONE, false);

    await search.search('я');

    expect(events).toEqual([]);
  });

  it('goes for no query the screen still asks to keep typing, too short for «За значенням»', async () => {
    const { search, events } = trackedOver(NONE, true, false);

    await search.search('яб');

    expect(events).toEqual([]);
  });

  it.each([
    ['a Word and a Correction', { words: [pack.word], corrections: [pack.correction] }],
    ['a Word and an Idiom', { words: [pack.word], idioms: [pack.idiom] }],
    ['a Word and a Synonym Row', { words: [pack.word], synonymRows: [pack.synonymRow] }],
    ['a Word and a Tip', { words: [pack.word], tips: [pack.tip] }],
    ['a Word and a match by meaning', { words: [pack.word], byMeaning: [pack.word] }],
    ['a Correction and an Idiom', { corrections: [pack.correction], idioms: [pack.idiom] }],
  ])('goes for no query that finds %s', async (_, found) => {
    const { search, events } = trackedOver({ ...NONE, ...found });

    await search.search('сум');

    expect(events).toEqual([]);
  });
});

describe('Search building what it reads', () => {
  /** 400 Words whose Lemmas start with «сум», so a query reads them all. */
  const words = Array.from({ length: 400 }, (_, index) =>
    word(`w_${String(index).padStart(3, '0')}`, { lemma: `сум${String(index).padStart(3, '0')}` }),
  );
  /** A clock that moves on 1 ms each time it is read. */
  const steppingClock = () => {
    let now = 0;
    return { now: () => new Date((now += 1)) };
  };
  /** A pause that resolves only when the test lets every pause asked so far go. */
  function heldPause() {
    const held: (() => void)[] = [];
    let total = 0;
    return {
      pause: () =>
        new Promise<void>((resolve) => {
          total += 1;
          held.push(resolve);
        }),
      /** The pauses asked and not let go yet. */
      asked: () => held.length,
      /** Every pause asked. */
      total: () => total,
      /** Lets the pauses go until none is asked any more. */
      async release() {
        for (let turns = 0; turns < 10_000; turns += 1) {
          await settle();
          const waiting = held.splice(0);
          if (waiting.length === 0) return;
          for (const resolve of waiting) resolve();
        }
      },
    };
  }
  async function slicedSearch(pause: () => Promise<void>, clock = steppingClock()) {
    return createSearch({
      content: createMemoryContentPort({ words }),
      edition: edition(),
      comparison: createTextComparison(edition()),
      userState: await openUserState({ port: createMemoryUserStatePort(new Map()) }),
      turns: { clock, pause },
    });
  }
  const settled = async (promise: Promise<unknown>) => {
    let done = false;
    void promise.then(() => (done = true));
    await settle();
    return done;
  };

  it('builds in slices, giving the app its turn between them, and finds what it finds in one piece', async () => {
    const pauses = heldPause();
    const search = await slicedSearch(pauses.pause);
    const whole = await searchOver({ words });

    const found = search.search('сум');
    await pauses.release();

    expect(pauses.total()).toBeGreaterThan(1);
    expect(await found).toEqual(await whole.search('сум'));
  });

  it('asks for a pause once a slice has run 8 ms, and not before', async () => {
    let paused = 0;
    const frozen = { now: () => new Date(0) };
    const search = await slicedSearch(() => {
      paused += 1;
      return Promise.resolve();
    }, frozen);
    await search.search('сум');
    expect(paused).toBe(0);

    const stepping = await slicedSearch(() => {
      paused += 1;
      return Promise.resolve();
    });
    await stepping.search('сум');
    expect(paused).toBeGreaterThan(1);
  });

  it('answers a query asked before it is built only once it is, never with nothing before', async () => {
    const pauses = heldPause();
    const search = await slicedSearch(pauses.pause);

    const found = search.search('сум');

    expect(await settled(found)).toBe(false);
    expect(pauses.asked()).toBeGreaterThan(0);
    await pauses.release();
    expect((await found).words).toHaveLength(50);
  });

  it('starts building when asked to prepare, before any query, and the query then waits for no slice', async () => {
    const pauses = heldPause();
    const search = await slicedSearch(pauses.pause);

    search.prepare();
    await settle();
    expect(pauses.asked()).toBeGreaterThan(0);
    await pauses.release();

    const found = search.search('сум');
    expect(await settled(found)).toBe(true);
    expect(pauses.asked()).toBe(0);
    expect((await found).words).toHaveLength(50);
  });

  it('prepares nothing while the Edition turns Search off', async () => {
    const pauses = heldPause();
    const search = createSearch({
      content: createMemoryContentPort({ words }),
      edition: edition(['search']),
      comparison: createTextComparison(edition(['search'])),
      userState: await openUserState({ port: createMemoryUserStatePort(new Map()) }),
      turns: { clock: steppingClock(), pause: pauses.pause },
    });

    search.prepare();
    await settle();

    expect(pauses.asked()).toBe(0);
  });

  it('tells Analytics of no query that found nothing before it is built', async () => {
    const pauses = heldPause();
    const events: unknown[] = [];
    const search = withNoResultEvent(await slicedSearch(pauses.pause), {
      track: (event) => {
        events.push(event);
        return Promise.resolve();
      },
    });

    const found = search.search('щщщ');
    expect(await settled(found)).toBe(false);
    expect(events).toEqual([]);
    await pauses.release();
    await found;

    expect(events).toEqual(['searchNoResult']);
  });
});

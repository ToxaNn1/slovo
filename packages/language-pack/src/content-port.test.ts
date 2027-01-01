import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { WordSchema } from '@slovo/contracts';
import type { ContentSnapshot } from '@slovo/contracts/api';
import { type ContentReadPort } from '@slovo/core';
import { createMemoryContentPort, ALL_KINDS, ENTRY_KINDS } from '@slovo/core/testing';

import { editionFiles, snapshotEntries } from './edition-folder';
import { buildFromSnapshot, openLanguagePack } from './index';
import {
  buildUkrainianPack,
  fixtureDir,
  ukrainianFolder,
  ukrainianSnapshot,
  validSnapshot,
} from './test-support';

// One contract for both adapters of the Core's content read port: the
// in-memory one the Core ships for tests, and the reader of a compiled pack.

const workDirs: string[] = [];

afterAll(() => {
  for (const dir of workDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function workDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'slovo-content-port-'));
  workDirs.push(dir);
  return dir;
}

/** Builds the Edition from a snapshot of its records into a pack and opens it. */
function openPack(editionDir: string, snapshot: ContentSnapshot) {
  const outFile = join(workDir(), 'language-pack.db');
  if (!buildFromSnapshot({ editionDir, snapshot, outFile }).ok)
    throw new Error(`${editionDir} does not build`);
  return openLanguagePack(outFile);
}

/** The UA Language Pack, built from its seed snapshot, opened. */
function openUkrainianPack() {
  return openPack(ukrainianFolder.dir, ukrainianSnapshot());
}

/** A Synonym Row of the fixture whose second member links the Word, Retired or not. */
const synonymRow = (id: string, wordId: string, retired = false) => ({
  kind: 'synonymRow' as const,
  id,
  dominant: { text: 'говорити', stress: [5], wordId },
  meaning: 'Тестове значення: висловлювати думки словами.',
  members: ['балакати', 'мовити', 'казати', 'теревенити', 'гомоніти'].map((text, place) =>
    place === 1 ? { text, stress: [1], wordId } : { text, stress: [1] },
  ),
  sources: [{ title: 'Тестове джерело' }],
  retired,
});

/**
 * The fixture Edition's snapshot with Correction c_fx0002 and Idiom i_fx0002
 * retired, so every kind has a Retired Entry, and Synonym Rows linking the
 * live Word w_fx0002 and the Retired Word w_fx0001, one of them Retired.
 */
function snapshotWithRetiredEntries(): ContentSnapshot {
  const snapshot = validSnapshot();
  const retiredIds = new Set(['c_fx0002', 'i_fx0002']);
  const retire = <E extends { readonly id: string }>(entry: E): E =>
    retiredIds.has(entry.id) ? { ...entry, retired: true } : entry;
  return {
    ...snapshot,
    corrections: snapshot.corrections.map(retire),
    idioms: snapshot.idioms.map(retire),
    synonymRows: [
      synonymRow('r_fx0001', 'w_fx0002', true),
      synonymRow('r_fx0002', 'w_fx0002'),
      synonymRow('r_fx0003', 'w_fx0002'),
      synonymRow('r_fx0004', 'w_fx0001'),
    ],
  };
}

/** The Categories and Entries of the fixture Edition with these records, through the one reader. */
function authored(snapshot: ContentSnapshot) {
  const config = editionFiles(fixtureDir('valid')).read('config');
  const { words, corrections, idioms, synonymRows } = snapshotEntries(snapshot);
  return {
    categories: config.categories,
    correctionCategories: config.correctionCategories,
    words: words.map(({ entry }) => entry),
    corrections: corrections.map(({ entry }) => entry),
    idioms: idioms.map(({ entry }) => entry),
    synonymRows: synonymRows.map(({ entry }) => entry),
  };
}

const adapters: [
  string,
  (snapshot: ContentSnapshot) => { content: ContentReadPort; close: () => void },
][] = [
  [
    'in memory',
    (snapshot) => ({
      content: createMemoryContentPort(authored(snapshot)),
      close: () => undefined,
    }),
  ],
  [
    'over a compiled pack',
    (snapshot) => {
      const pack = openPack(fixtureDir('valid'), snapshot);
      return {
        content: pack,
        close: () => {
          pack.close();
        },
      };
    },
  ],
];

describe.each(adapters)('the content read port %s', (_, open) => {
  let content: ContentReadPort;
  let close: () => void;

  beforeAll(() => {
    ({ content, close } = open(snapshotWithRetiredEntries()));
  });

  afterAll(() => {
    close();
  });

  it('lists every Category in the Edition order with its display name, description and tone, one of Retired Words only included', async () => {
    expect(await content.listCategories()).toEqual([
      { id: 'nature', displayName: 'Природа', description: 'Ліс, поле й небо.', tone: 'loud' },
      { id: 'speech', displayName: 'Мовлення', description: 'Як говорили колись.', tone: 'quiet' },
    ]);
  });

  it("lists every Category of Corrections in the Edition order with its description and tone, apart from the Words' Categories", async () => {
    expect(await content.listCorrectionCategories()).toEqual([
      { id: 'work', displayName: 'На роботі', description: 'Слова для наради.', tone: 'loud' },
      { id: 'shop', displayName: 'У магазині', description: 'Слова біля каси.', tone: 'quiet' },
    ]);
  });

  it('lists the live Words in a stable order, leaving a Retired Word out', async () => {
    expect(await content.listIds('word')).toEqual(['w_fx0002', 'w_fx0003']);
  });

  it("lists the live ids of every kind, each with the kind's prefix, leaving a Retired Entry out", async () => {
    for (const kind of ALL_KINDS) {
      const ids = await content.listIds(kind);
      const { idPrefix } = ENTRY_KINDS[kind];

      expect(
        ids.every((id) => id.startsWith(idPrefix)),
        kind,
      ).toBe(true);
      const listed = await content.getEntries(ids);
      expect(idsOf(listed), kind).toEqual([...ids].toSorted());
      expect(
        listed.every((entry) => entry.kind === kind && !entry.retired),
        kind,
      ).toBe(true);
    }
    expect(await content.listIds('correction')).toEqual(['c_fx0001', 'c_fx0003', 'c_fx0004']);
    expect(await content.listIds('idiom')).toEqual(['i_fx0001']);
    expect(await content.listIds('synonymRow')).toEqual(['r_fx0002', 'r_fx0003', 'r_fx0004']);
    expect(await content.listIds('tip')).toEqual([]);
  });

  it('lists the live Words of one Category', async () => {
    expect(await content.listIds('word', 'speech')).toEqual(['w_fx0002', 'w_fx0003']);
    // Its only Word is Retired.
    expect(await content.listIds('word', 'nature')).toEqual([]);
    expect(await content.listIds('word', 'unknown')).toEqual([]);
  });

  /** The Entries by id, as `getEntries` gives them, in id order. */
  const byId = (entries: readonly { id: string }[]) =>
    entries.toSorted((a, b) => a.id.localeCompare(b.id));
  const idsOf = (entries: readonly { id: string }[]) => entries.map(({ id }) => id).toSorted();
  /** One Entry by id. */
  const one = async (id: string) => (await content.getEntries([id]))[0];

  it('gives the live Words themselves in the order it lists them, each as by id', async () => {
    const words = await content.listWords();

    expect(words.map((word) => word.id)).toEqual(await content.listIds('word'));
    expect(byId(await content.getEntries(words.map((word) => word.id)))).toEqual(words);
  });

  it('gives every Word as its schema writes it, though the reader does not parse it again', async () => {
    const words = await content.listWords();
    const retired = await one('w_fx0001');

    for (const word of [...words, retired]) expect(word).toEqual(WordSchema.parse(word));
  });

  it('gives any Entry by id whatever its kind, a Retired one included, and nothing for an unknown id', async () => {
    expect(await one('w_fx0002')).toMatchObject({ kind: 'word', lemma: 'балакучий' });
    expect(await one('w_fx0001')).toMatchObject({ kind: 'word', retired: true });
    expect(await one('c_fx0001')).toMatchObject({ kind: 'correction', retired: false });
    expect(await one('c_fx0002')).toMatchObject({ kind: 'correction', retired: true });
    expect(await one('i_fx0001')).toEqual({
      kind: 'idiom',
      id: 'i_fx0001',
      expression: 'бити байдики',
      idiomType: 'idiom',
      primaryDefinition: 'Тестове значення: ледарювати, нічого не робити.',
      extraDefinitions: ['Тестове друге значення: марнувати час.'],
      examples: [{ text: 'Цілий день він бив байдики.', author: 'Тестовий автор' }],
      etymology: 'Тестове походження: від назви цурпалків для дитячої гри.',
      sources: [{ title: 'Тестове джерело', url: 'https://example.org/baidyky' }],
      outOfGame: false,
      retired: false,
    });
    expect(await one('i_fx0002')).toMatchObject({ idiomType: 'placeName', retired: true });
    for (const id of ['w_missing', 'c_missing', 'i_missing']) {
      expect(await one(id)).toBeUndefined();
    }
  });

  /** More ids than one read of the pack binds, none of them in the pack. */
  const manyMissing = Array.from({ length: 1200 }, (_, place) => `x_${String(place)}`);

  it('gives the Entries of many ids of every kind at once, each as by id, leaving an unknown id out', async () => {
    const ids = ['w_fx0002', 'c_fx0002', 'i_fx0001', 'w_fx0001', 'c_fx0001', 'i_fx0002'];

    const entries = await content.getEntries([...manyMissing, ...ids]);

    expect(idsOf(entries)).toEqual(ids.toSorted());
    for (const entry of entries) expect(entry).toEqual(await one(entry.id));
    expect(await content.getEntries([])).toEqual([]);
  });

  it('lists the live Words linked to a Correction, leaving a Retired Word out', async () => {
    expect(await content.listLinkedWordIds('c_fx0002')).toEqual(['w_fx0002']);
    // Linked from a Retired Word only.
    expect(await content.listLinkedWordIds('c_fx0003')).toEqual([]);
    expect(await content.listLinkedWordIds('c_fx0004')).toEqual([]);
  });

  it('lists the Lemma of every live Word under its id, a Retired Word left out', async () => {
    const lemmas = await content.listLemmas();
    const words = await content.listWords();
    expect(words.length).toBeGreaterThan(0);
    expect(lemmas).toEqual(words.map(({ id, lemma }) => ({ id, lemma })));
  });

  it('lists the live Synonym Rows linking a live Word as a member, leaving out a Retired row and a Retired Word', async () => {
    expect(await content.listLinkingSynonymRowIds('w_fx0002')).toEqual(['r_fx0002', 'r_fx0003']);
    // Linked only from a Retired Word, and named nowhere.
    expect(await content.listLinkingSynonymRowIds('w_fx0001')).toEqual([]);
    expect(await content.listLinkingSynonymRowIds('w_missing')).toEqual([]);
  });
});

/**
 * Every test here builds or opens the whole UA Edition, about 1.6 s on an
 * idle machine since content wave 4. On a busy machine that comes close to
 * Vitest's 5 s default, so these tests get the Feed walk's 20 s.
 */
const PACK_TIMEOUT_MS = 20_000;

describe('the Ukrainian Language Pack', { timeout: PACK_TIMEOUT_MS }, () => {
  it('builds', () => {
    const result = buildUkrainianPack(join(workDir(), 'language-pack.db'));

    expect(result.ok).toBe(true);
  });

  it('lists the Categories in their order, keeping the ids its Words already use', async () => {
    const pack = openUkrainianPack();
    try {
      const categories = await pack.listCategories();

      expect(categories.map(({ displayName }) => displayName)).toEqual([
        'Людина і тіло',
        'Емоції та характер',
        'Природа і погода',
        'Хата і побут',
        'Техніка',
        'Військова справа',
        'Мистецтво і культура',
        'Історія та старовина',
        'Наука',
        'Мова і мовлення',
        'Діалекти',
        'Дотепна лайка',
        'Народні назви',
        'Старі ремесла',
        'Розстріляна лексика',
        'Слова-хамелеони',
        'Дії та рухи',
        'Якості й ознаки',
        'Право, гроші, громада',
        'Різне',
      ]);
      expect(categories.map(({ id }) => id)).toEqual(
        expect.arrayContaining(['nature-weather', 'household-crafts', 'language-speech']),
      );
    } finally {
      pack.close();
    }
  });

  it('lists each Subcategory with a live Word once, with its Category, and none of Retired Words only', async () => {
    const [first, second] = ukrainianFolder.config.categories.filter(
      ({ subcategories = [] }) => subcategories.length > 1,
    );
    const [filled, retiredOnly] = first?.subcategories ?? [];
    const other = second?.subcategories?.[0];
    if (!first || !second || !filled || !retiredOnly || !other)
      throw new Error('The UA Edition has no two Categories with Subcategories');
    const snapshot = ukrainianSnapshot();
    const liveOf = (categoryId: string) =>
      snapshot.words.filter((word) => !word.retired && word.categoryId === categoryId);
    const [one, twin, retired] = liveOf(first.id);
    const [apart] = liveOf(second.id);
    if (!one || !twin || !retired || !apart) throw new Error('The UA seed has too few Words');
    const changed = new Map([
      [one.id, { ...one, subcategoryId: filled.id }],
      [twin.id, { ...twin, subcategoryId: filled.id }],
      [retired.id, { ...retired, subcategoryId: retiredOnly.id, retired: true }],
      [apart.id, { ...apart, subcategoryId: other.id }],
    ]);
    const words = snapshot.words.map((word) => changed.get(word.id) ?? word);

    const pack = openPack(ukrainianFolder.dir, { ...snapshot, words });
    try {
      for (const content of [pack, createMemoryContentPort({ words })]) {
        const listed = await content.listSubcategoriesWithWords();
        expect(listed).toHaveLength(2);
        expect(listed).toEqual(
          expect.arrayContaining([
            { categoryId: first.id, subcategoryId: filled.id },
            { categoryId: second.id, subcategoryId: other.id },
          ]),
        );
      }
    } finally {
      pack.close();
    }
  });

  it('lists the 7 Categories of Corrections in their order, every one holding live Corrections', async () => {
    const pack = openUkrainianPack();
    try {
      const categories = await pack.listCorrectionCategories();
      const corrections = await pack.getEntries(await pack.listIds('correction'));

      expect(categories.map(({ displayName }) => displayName)).toEqual([
        'У розмові',
        'Вдома',
        'На роботі',
        'У магазині',
        'У дорозі',
        'У школі',
        'Дозвілля і медіа',
      ]);
      expect(
        new Set(corrections.map((entry) => (entry.kind === 'correction' ? entry.categoryId : ''))),
      ).toEqual(new Set(categories.map(({ id }) => id)));
    } finally {
      pack.close();
    }
  });

  it('holds at least 15 Words in «Діалекти», each with the dialectal register label and a region', async () => {
    const pack = openUkrainianPack();
    try {
      const words = await pack.getEntries(await pack.listIds('word', 'dialects'));

      expect(words.length).toBeGreaterThanOrEqual(15);
      for (const word of words) {
        expect(word).toMatchObject({
          kind: 'word',
          registers: expect.arrayContaining(['dialectal']) as unknown,
          region: expect.any(String) as unknown,
        });
      }
    } finally {
      pack.close();
    }
  });

  it('holds at least 15 Words in «Дотепна лайка», each with its Stress', async () => {
    const pack = openUkrainianPack();
    try {
      const words = await pack.getEntries(await pack.listIds('word', 'witty-insults'));

      expect(words.length).toBeGreaterThanOrEqual(15);
      for (const word of words) {
        expect(word.kind === 'word' && word.stress).not.toEqual([]);
      }
    } finally {
      pack.close();
    }
  });

  it('holds at least 15 Words in «Народні назви», each with its sources', async () => {
    const pack = openUkrainianPack();
    try {
      const words = await pack.getEntries(await pack.listIds('word', 'folk-names'));

      expect(words.length).toBeGreaterThanOrEqual(15);
      for (const word of words) {
        expect(word.kind === 'word' && word.sources).not.toEqual([]);
      }
    } finally {
      pack.close();
    }
  });

  it('holds at least 15 Words in «Старі ремесла», each with its sources', async () => {
    const pack = openUkrainianPack();
    try {
      const words = await pack.getEntries(await pack.listIds('word', 'old-crafts'));

      expect(words.length).toBeGreaterThanOrEqual(15);
      for (const word of words) {
        expect(word.kind === 'word' && word.sources).not.toEqual([]);
      }
    } finally {
      pack.close();
    }
  });

  it('holds at least 15 Idioms of type proverb, each with its sources', async () => {
    const pack = openUkrainianPack();
    try {
      const idioms = await pack.getEntries(await pack.listIds('idiom'));
      const proverbs = idioms.filter(
        (idiom) => idiom.kind === 'idiom' && idiom.idiomType === 'proverb',
      );

      expect(proverbs.length).toBeGreaterThanOrEqual(15);
      for (const proverb of proverbs) {
        expect(proverb.kind === 'idiom' && proverb.sources).not.toEqual([]);
      }
    } finally {
      pack.close();
    }
  });

  it.each([
    ['Розстріляна лексика', 'repressed-words'],
    ['Слова-хамелеони', 'chameleon-words'],
  ])('holds 15 Words in «%s», each with its history and sources', async (_name, categoryId) => {
    const pack = openUkrainianPack();
    try {
      const words = await pack.getEntries(await pack.listIds('word', categoryId));

      expect(words).toHaveLength(15);
      for (const word of words) {
        expect(word.kind === 'word' && word.history).toBeTruthy();
        expect(word.kind === 'word' && word.sources).not.toEqual([]);
      }
    } finally {
      pack.close();
    }
  });

  it('lists every live Word under its own Category', async () => {
    const pack = openUkrainianPack();
    try {
      const byCategory = await Promise.all(
        (await pack.listCategories()).map(async ({ id }) => ({
          id,
          wordIds: await pack.listIds('word', id),
        })),
      );
      for (const { id, wordIds } of byCategory) {
        const words = await pack.getEntries(wordIds);
        expect(words).toHaveLength(wordIds.length);
        expect(
          words.every((word) => word.kind === 'word' && word.categoryId === id && !word.retired),
        ).toBe(true);
      }
      const listed = byCategory.flatMap(({ wordIds }) => wordIds);
      expect(listed.toSorted()).toEqual([...(await pack.listIds('word'))].toSorted());
    } finally {
      pack.close();
    }
  });

  it('gives every live Word at once as it gives each by id', async () => {
    const pack = openUkrainianPack();
    try {
      const words = await pack.listWords();

      expect(words.map((word) => word.id)).toEqual(await pack.listIds('word'));
      const each = await pack.getEntries(words.map((word) => word.id));
      expect(each.toSorted((a, b) => a.id.localeCompare(b.id))).toEqual(words);
      for (const word of words) expect(word).toEqual(WordSchema.parse(word));
    } finally {
      pack.close();
    }
  });
});

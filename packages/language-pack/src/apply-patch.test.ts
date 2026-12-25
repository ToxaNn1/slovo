import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import {
  categoryAlone,
  type Category,
  type CuratedCollection,
  type RecordingRow,
  type Word,
} from '@slovo/contracts';
import { PATCH_FORMAT, type Patch } from '@slovo/contracts/api';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { buildFromSnapshot } from './build';
import { applyPatch, openLanguagePack, patchStateOf, type NodeLanguagePack } from './index';
import { mediaOf } from './media-rows';
import { nodePackDatabase } from './read-pack';
import { buildUkrainianPack, ukrainianFolder, ukrainianSnapshot } from './test-support';

// Patches applied to the UA Language Pack opened writable, as the app's pack is (ADR 0090).

let dir: string;
let builtFile: string;
const snapshot = ukrainianSnapshot();
const opened: NodeLanguagePack[] = [];

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'slovo-apply-patch-'));
  builtFile = join(dir, 'built.db');
  if (!buildUkrainianPack(builtFile).ok) throw new Error('No UA pack');
});

afterEach(() => {
  for (const pack of opened.splice(0)) pack.close();
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

let copies = 0;
/** A fresh writable copy of the built pack. */
function writablePack(): NodeLanguagePack {
  copies += 1;
  const file = join(dir, `pack-${String(copies)}.db`);
  copyFileSync(builtFile, file);
  const pack = openLanguagePack(file, { writable: true });
  opened.push(pack);
  return pack;
}

/** Two live Words of the snapshot. */
const [first, second] = snapshot.words.filter((word) => !word.retired);
if (first === undefined || second === undefined) throw new Error('The UA snapshot has no Words');

function patchOf(records: Partial<Patch> = {}): Patch {
  return {
    editionId: snapshot.editionId,
    since: snapshot.contentVersion,
    contentVersion: snapshot.contentVersion + 1,
    patchFormat: PATCH_FORMAT,
    words: [],
    idioms: [],
    corrections: [],
    tips: [],
    synonymRows: [],
    curatedCollections: [],
    crosswordDays: [],
    mediaBase: 'https://media.slovo.test',
    recordings: [],
    illustrations: [],
    ...records,
  };
}

const changed = (word: Word): Word => ({
  ...word,
  primaryDefinition: 'A new meaning.',
  extraDefinitions: [],
  examples: [{ text: 'A new example.' }],
});

describe('applying a Patch', () => {
  it('drops the content checksum of the built pack, which no longer names its content', async () => {
    const pack = writablePack();
    expect((await pack.metadata()).contentChecksum).toBeDefined();

    await applyPatch(pack.writer, patchOf({ words: [changed(first)] }), '"next"');

    const metadata = await pack.metadata();
    expect(metadata.contentVersion).toBe(snapshot.contentVersion + 1);
    expect(metadata.contentChecksum).toBeUndefined();
  });

  it('replaces a changed Word, its child rows too, and moves the content version and ETag on', async () => {
    const pack = writablePack();

    await applyPatch(pack.writer, patchOf({ words: [changed(first)] }), '"next"');

    const [read] = await pack.getEntries([first.id]);
    expect(read).toMatchObject({
      id: first.id,
      primaryDefinition: 'A new meaning.',
      extraDefinitions: [],
      examples: [{ text: 'A new example.' }],
    });
    expect((await pack.metadata()).contentVersion).toBe(snapshot.contentVersion + 1);
  });

  it('keeps the ETag of the Patch applied last', async () => {
    const pack = writablePack();
    const file = join(dir, `pack-${String(copies)}.db`);

    await applyPatch(pack.writer, patchOf(), '"next"');

    const db = new DatabaseSync(file, { readOnly: true });
    expect(await patchStateOf(nodePackDatabase(db))).toEqual({
      editionId: snapshot.editionId,
      contentVersion: snapshot.contentVersion + 1,
      etag: '"next"',
    });
    db.close();
  });

  it('adds a new Word', async () => {
    const pack = writablePack();
    const added: Word = { ...first, id: 'w_patchadded', lemma: 'новеньке' };

    await applyPatch(pack.writer, patchOf({ words: [added] }), '"next"');

    expect(await pack.getEntries([added.id])).toEqual([added]);
    expect(await pack.listIds('word')).toContain(added.id);
  });

  it('retires a Word with the Word that replaces it, and lists the two', async () => {
    const pack = writablePack();
    const [, second] = snapshot.words;
    if (second === undefined) throw new Error('The fixture has two Words');
    const replaced: Word = { ...first, retired: true, replacedBy: second.id };
    expect(await pack.listReplacedWords()).toEqual([]);

    await applyPatch(pack.writer, patchOf({ words: [replaced] }), '"next"');

    expect(await pack.getEntries([first.id])).toEqual([replaced]);
    expect(await pack.listReplacedWords()).toEqual([{ id: first.id, replacedBy: second.id }]);
  });

  it('brings a Correction, an Idiom, a Synonym Row and a Tip its rarity and takes it away again (ADR 0217)', async () => {
    const pack = writablePack();
    const [correction] = snapshot.corrections;
    const [idiom] = snapshot.idioms;
    const [synonymRow] = snapshot.synonymRows;
    const [tip] = snapshot.tips;
    if (!correction || !idiom || !synonymRow || !tip)
      throw new Error('The UA snapshot has every kind');
    const rated = {
      corrections: [{ ...correction, rarity: 1 as const }],
      idioms: [{ ...idiom, rarity: 2 as const }],
      synonymRows: [{ ...synonymRow, rarity: 4 as const }],
      tips: [{ ...tip, rarity: 5 as const }],
    };
    const ids = [correction.id, idiom.id, synonymRow.id, tip.id];

    await applyPatch(pack.writer, patchOf(rated), '"next"');
    expect((await pack.getEntries(ids)).map((entry) => entry.rarity)).toEqual([1, 2, 4, 5]);

    // The snapshot's records carry no rarity: patching them back takes it away.
    await applyPatch(
      pack.writer,
      patchOf({
        since: snapshot.contentVersion + 1,
        contentVersion: snapshot.contentVersion + 2,
        corrections: [correction],
        idioms: [idiom],
        synonymRows: [synonymRow],
        tips: [tip],
      }),
      '"later"',
    );
    expect(await pack.getEntries(ids)).toEqual([correction, idiom, synonymRow, tip]);
  });

  it('brings a Correction its own Distractors and takes them away again (ADR 0228)', async () => {
    const pack = writablePack();
    const [correction] = snapshot.corrections;
    if (!correction) throw new Error('The UA snapshot has a Correction');
    const { distractors: _none, ...plain } = correction;
    const withOwn = {
      ...plain,
      distractors: ['перший', 'другий', 'третій'] satisfies [string, string, string],
    };

    await applyPatch(pack.writer, patchOf({ corrections: [withOwn] }), '"next"');
    expect(await pack.getEntries([correction.id])).toEqual([withOwn]);

    await applyPatch(
      pack.writer,
      patchOf({
        since: snapshot.contentVersion + 1,
        contentVersion: snapshot.contentVersion + 2,
        corrections: [plain],
      }),
      '"later"',
    );
    expect(await pack.getEntries([correction.id])).toEqual([plain]);
  });

  it('brings a Word and an Idiom their Distractor pools in order and takes them away again (ADR 0232)', async () => {
    const pack = writablePack();
    const [idiom] = snapshot.idioms;
    if (!idiom) throw new Error('The UA snapshot has an Idiom');
    const { distractorIds: _noWordPool, ...plainWord } = first;
    const { distractorIds: _noIdiomPool, ...plainIdiom } = idiom;
    const wordPool = ['w_zz', 'w_aa', second.id, 'w_mm', 'w_bb', 'w_yy'];
    const idiomPool = ['i_zz', 'i_aa', 'i_mm', 'i_bb', 'i_yy', 'i_cc', 'i_dd'];
    const pooledWord: Word = { ...plainWord, distractorIds: wordPool };
    const pooledIdiom = { ...plainIdiom, distractorIds: idiomPool };

    await applyPatch(
      pack.writer,
      patchOf({ words: [pooledWord], idioms: [pooledIdiom] }),
      '"next"',
    );
    expect(await pack.getEntries([first.id])).toEqual([pooledWord]);
    expect(await pack.getEntries([idiom.id])).toEqual([pooledIdiom]);

    await applyPatch(
      pack.writer,
      patchOf({
        since: snapshot.contentVersion + 1,
        contentVersion: snapshot.contentVersion + 2,
        words: [plainWord],
        idioms: [plainIdiom],
      }),
      '"later"',
    );
    expect(await pack.getEntries([first.id])).toEqual([plainWord]);
    expect(await pack.getEntries([idiom.id])).toEqual([plainIdiom]);
  });

  it('keeps a Word and an Idiom out of the games and lets them back in (ADR 0232)', async () => {
    const pack = writablePack();
    const [idiom] = snapshot.idioms;
    if (!idiom) throw new Error('The UA snapshot has an Idiom');
    const keptOut = { word: { ...first, outOfGame: true }, idiom: { ...idiom, outOfGame: true } };

    await applyPatch(
      pack.writer,
      patchOf({ words: [keptOut.word], idioms: [keptOut.idiom] }),
      '"next"',
    );
    expect(await pack.getEntries([first.id])).toEqual([keptOut.word]);
    expect(await pack.getEntries([idiom.id])).toEqual([keptOut.idiom]);

    await applyPatch(
      pack.writer,
      patchOf({
        since: snapshot.contentVersion + 1,
        contentVersion: snapshot.contentVersion + 2,
        words: [{ ...first, outOfGame: false }],
        idioms: [{ ...idiom, outOfGame: false }],
      }),
      '"later"',
    );
    expect(await pack.getEntries([first.id])).toEqual([{ ...first, outOfGame: false }]);
    expect(await pack.getEntries([idiom.id])).toEqual([{ ...idiom, outOfGame: false }]);
  });

  it('lets a build before the mark write a new Word and Idiom, which then stay in the games', () => {
    writablePack();
    const file = join(dir, `pack-${String(copies)}.db`);
    const [idiom] = snapshot.idioms;
    if (!idiom) throw new Error('The UA snapshot has an Idiom');
    const db = new DatabaseSync(file);
    // The inserts of the build before, which name no `out_of_game` column.
    db.prepare("INSERT INTO entries (id, kind) VALUES ('w_before', 'word')").run();
    db.prepare(
      `INSERT INTO words (id, lemma, part_of_speech, category_id, rarity, retired)
       SELECT 'w_before', lemma, part_of_speech, category_id, rarity, 0 FROM words WHERE id = ?`,
    ).run(first.id);
    db.prepare("INSERT INTO entries (id, kind) VALUES ('i_before', 'idiom')").run();
    db.prepare(
      `INSERT INTO idioms (id, expression, idiom_type, etymology, retired, rarity)
       SELECT 'i_before', expression, idiom_type, etymology, 0, rarity FROM idioms WHERE id = ?`,
    ).run(idiom.id);

    expect(db.prepare("SELECT out_of_game FROM words WHERE id = 'w_before'").get()).toEqual({
      out_of_game: 0,
    });
    expect(db.prepare("SELECT out_of_game FROM idioms WHERE id = 'i_before'").get()).toEqual({
      out_of_game: 0,
    });
    db.close();
  });

  it('brings a Word its Short Definition and takes it away again', async () => {
    const pack = writablePack();
    const short: Word = { ...first, shortDefinition: 'A short meaning.' };

    await applyPatch(pack.writer, patchOf({ words: [short] }), '"next"');
    expect(await pack.getEntries([first.id])).toEqual([short]);

    await applyPatch(
      pack.writer,
      patchOf({
        since: snapshot.contentVersion + 1,
        contentVersion: snapshot.contentVersion + 2,
        words: [first],
      }),
      '"after"',
    );
    expect(await pack.getEntries([first.id])).toEqual([first]);
  });

  it('brings a verb its aspect and takes it away again', async () => {
    const pack = writablePack();
    const { gender: _gender, ...noun } = first;
    const verb: Word = { ...noun, partOfSpeech: 'verb', aspect: 'perfective' };

    await applyPatch(pack.writer, patchOf({ words: [verb] }), '"next"');
    expect(await pack.getEntries([first.id])).toEqual([verb]);

    const { aspect: _aspect, ...withoutAspect } = verb;
    await applyPatch(
      pack.writer,
      patchOf({
        since: snapshot.contentVersion + 1,
        contentVersion: snapshot.contentVersion + 2,
        words: [withoutAspect],
      }),
      '"after"',
    );
    expect(await pack.getEntries([first.id])).toEqual([withoutAspect]);
  });

  it('brings a Word its Subcategory and takes it away again (ADR 0239)', async () => {
    const pack = writablePack();
    const sorted: Word = { ...first, subcategoryId: 'gossip' };

    await applyPatch(pack.writer, patchOf({ words: [sorted] }), '"next"');
    expect(await pack.getEntries([first.id])).toEqual([sorted]);

    await applyPatch(
      pack.writer,
      patchOf({
        since: snapshot.contentVersion + 1,
        contentVersion: snapshot.contentVersion + 2,
        words: [first],
      }),
      '"after"',
    );
    expect(await pack.getEntries([first.id])).toEqual([first]);
  });

  it('keeps a pack with a Short Definition in the shape the build before it reads', async () => {
    const pack = writablePack();
    const file = join(dir, `pack-${String(copies)}.db`);
    await applyPatch(
      pack.writer,
      patchOf({ words: [{ ...first, shortDefinition: 'A short meaning.' }] }),
      '"next"',
    );

    // The statements the build before runs on a Word: its read, and its Patch upsert, which names
    // 13 columns and not the Short Definition, for a Word the pack has and for a new one.
    const columns =
      'id, lemma, part_of_speech, gender, category_id, rarity, etymology, region, history, origin, illustration, retired, needs_new_recording';
    const upsertBefore = `
      INSERT INTO words (${columns}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET
        lemma = excluded.lemma, part_of_speech = excluded.part_of_speech, gender = excluded.gender,
        category_id = excluded.category_id, rarity = excluded.rarity, etymology = excluded.etymology,
        region = excluded.region, history = excluded.history, origin = excluded.origin,
        illustration = excluded.illustration, retired = excluded.retired`;
    const db = new DatabaseSync(file);
    expect((await pack.metadata()).packFormat).toBe(14);
    expect(db.prepare('SELECT * FROM words WHERE id = ?').all(first.id)).toEqual([
      expect.objectContaining({ id: first.id, lemma: first.lemma, retired: 0 }),
    ]);
    const row = db.prepare(`SELECT ${columns} FROM words WHERE id = ?`).get(first.id);
    if (row === undefined) throw new Error('The Word is not in the pack');
    const values = Object.values(row);
    const newId = 'w_buildbefore';
    db.prepare("INSERT INTO entries (id, kind) VALUES (?, 'word')").run(newId);

    expect(() => db.prepare(upsertBefore).run(...values)).not.toThrow();
    expect(() => db.prepare(upsertBefore).run(newId, ...values.slice(1))).not.toThrow();
    expect(db.prepare('SELECT short_definition FROM words WHERE id = ?').get(newId)).toEqual({
      short_definition: null,
    });
    db.close();
  });

  it('takes a retired Word out of the live ids and keeps it readable by id', async () => {
    const pack = writablePack();

    await applyPatch(pack.writer, patchOf({ words: [{ ...first, retired: true }] }), '"next"');

    expect(await pack.listIds('word')).not.toContain(first.id);
    expect(await pack.getEntries([first.id])).toMatchObject([{ id: first.id, retired: true }]);
  });

  it('removes a Retired collection, row and Entries, and brings it back when it returns', async () => {
    const pack = writablePack();
    const collection: CuratedCollection = {
      id: 'cc_patchadded',
      name: 'Нова добірка',
      description: 'Добірка з Patch.',
      publishedOn: '2026-01-01',
      entryIds: [first.id, second.id],
      retired: false,
    };
    const next = (since: number, curatedCollections: CuratedCollection[]): Patch => ({
      ...patchOf({ curatedCollections }),
      since,
      contentVersion: since + 1,
    });
    const ids = async () => (await pack.listCuratedCollections()).map(({ id }) => id);
    const v = snapshot.contentVersion;

    await applyPatch(pack.writer, next(v, [collection]), '"1"');
    expect(await ids()).toContain(collection.id);

    await applyPatch(pack.writer, next(v + 1, [{ ...collection, retired: true }]), '"2"');
    expect(await ids()).not.toContain(collection.id);

    await applyPatch(pack.writer, next(v + 2, [collection]), '"3"');
    expect(await pack.listCuratedCollections()).toContainEqual(collection);
  });

  it('rolls the whole Patch back when a record fails half-way', async () => {
    const pack = writablePack();
    // Two stress marks on one position break the key of `word_stress`.
    const broken: Word = { ...second, stress: [0, 0] };

    await expect(
      applyPatch(pack.writer, patchOf({ words: [changed(first), broken] }), '"next"'),
    ).rejects.toThrow();

    expect(await pack.getEntries([first.id])).toEqual([first]);
    expect((await pack.metadata()).contentVersion).toBe(snapshot.contentVersion);
  });

  it('refuses a Patch of another Edition or from another content version', async () => {
    const pack = writablePack();

    await expect(applyPatch(pack.writer, { ...patchOf(), editionId: 'en' }, '"x"')).rejects.toThrow(
      /does not apply/,
    );
    await expect(
      applyPatch(pack.writer, { ...patchOf(), since: snapshot.contentVersion - 1 }, '"x"'),
    ).rejects.toThrow(/does not apply/);
    expect((await pack.metadata()).contentVersion).toBe(snapshot.contentVersion);
  });

  it('clears the mark of a Word whose new Recording the Patch brings, and keeps it on the others', async () => {
    const file = join(dir, 'marked.db');
    const built = buildFromSnapshot({
      editionDir: ukrainianFolder.dir,
      snapshot: { ...snapshot, needsNewRecording: [first.id, second.id].sort() },
      outFile: file,
    });
    if (!built.ok) throw new Error('No marked UA pack');
    const pack = openLanguagePack(file, { writable: true });
    opened.push(pack);
    const recording: RecordingRow = {
      wordId: first.id,
      narratorVoice: 'oksana',
      recordingKind: 'plain',
      hash: 'a'.repeat(64),
      size: 1000,
      durationMs: 900,
      retired: false,
    };

    await applyPatch(pack.writer, patchOf({ recordings: [recording] }), '"next"');

    const db = new DatabaseSync(file, { readOnly: true });
    const media = async (wordId: string) => mediaOf(nodePackDatabase(db), wordId);
    expect(await media(first.id)).toMatchObject({ needsNewRecording: false });
    expect((await media(first.id)).recordings).toContainEqual(
      expect.objectContaining({ hash: recording.hash }),
    );
    expect(await media(second.id)).toMatchObject({ needsNewRecording: true });
    db.close();
  });

  it('replaces the child rows of every Entry kind it brings again, never doubling them', async () => {
    const pack = writablePack();
    const live = <T extends { retired: boolean }>(rows: readonly T[]): T[] =>
      rows.filter((row) => !row.retired).slice(0, 1);
    const records = {
      corrections: live(snapshot.corrections),
      idioms: live(snapshot.idioms),
      synonymRows: live(snapshot.synonymRows),
      tips: live(snapshot.tips),
    };
    const ids = Object.values(records).flatMap((rows) => rows.map(({ id }) => id));
    expect(ids).toHaveLength(4);
    const before = await pack.getEntries(ids);

    await applyPatch(pack.writer, patchOf(records), '"again"');

    expect(await pack.getEntries(ids)).toEqual(before);
  });

  it('refuses every Patch on a pack opened read-only, the default', async () => {
    const pack = openLanguagePack(builtFile);
    opened.push(pack);

    await expect(applyPatch(pack.writer, patchOf(), '"x"')).rejects.toThrow(/readonly/);
    expect((await pack.metadata()).contentVersion).toBe(snapshot.contentVersion);
  });

  it('applies a Patch that keeps the content version, as it lowers nothing', async () => {
    const pack = writablePack();

    await applyPatch(
      pack.writer,
      { ...patchOf(), contentVersion: snapshot.contentVersion },
      '"same"',
    );

    expect((await pack.metadata()).contentVersion).toBe(snapshot.contentVersion);
  });

  describe('the Categories it carries (#2685)', () => {
    // A Patch carries each Category without its Subcategories (ADR 0239).
    const categories = ukrainianFolder.config.categories.map(categoryAlone);
    const { correctionCategories } = ukrainianFolder.config;
    const newCategory: Category = {
      id: 'patched-in',
      displayName: 'Нова тема',
      description: 'Тема, що приходить латкою.',
      tone: 'loud',
    };

    it('takes a new Category of Words in its place in the list, with its Words', async () => {
      const pack = writablePack();
      const [head, ...rest] = categories;
      if (head === undefined) throw new Error('The UA Edition has no Categories');
      const moved: Word = { ...first, categoryId: newCategory.id };

      await applyPatch(
        pack.writer,
        patchOf({ categories: [head, newCategory, ...rest], correctionCategories, words: [moved] }),
        '"categories"',
      );

      expect(await pack.listCategories()).toEqual([head, newCategory, ...rest]);
      expect(await pack.listIds('word', newCategory.id)).toEqual([first.id]);
    });

    it('changes a Category in place in both lists', async () => {
      const pack = writablePack();
      const [kept, ...rest] = categories;
      const [correctionKept, ...correctionRest] = correctionCategories;
      if (kept === undefined || correctionKept === undefined) throw new Error('No Categories');
      const renamed: Category = { ...kept, displayName: 'Інша назва', tone: 'quiet' };
      const correctionRenamed: Category = { ...correctionKept, description: 'Інший опис.' };

      await applyPatch(
        pack.writer,
        patchOf({
          categories: [renamed, ...rest],
          correctionCategories: [correctionRenamed, ...correctionRest],
        }),
        '"renamed"',
      );

      expect(await pack.listCategories()).toEqual([renamed, ...rest]);
      expect(await pack.listCorrectionCategories()).toEqual([correctionRenamed, ...correctionRest]);
    });

    it('drops a Category the Edition no longer lists once no Word is in it, and keeps it while one is', async () => {
      const pack = writablePack();
      const moved: Word = { ...first, categoryId: newCategory.id };
      await applyPatch(
        pack.writer,
        patchOf({ categories: [...categories, newCategory], words: [moved] }),
        '"added"',
      );

      await applyPatch(
        pack.writer,
        {
          ...patchOf({ categories }),
          since: snapshot.contentVersion + 1,
          contentVersion: snapshot.contentVersion + 2,
        },
        '"listed-no-more"',
      );
      expect(await pack.listCategories()).toEqual([...categories, newCategory]);

      await applyPatch(
        pack.writer,
        {
          ...patchOf({ categories, words: [{ ...moved, categoryId: first.categoryId }] }),
          since: snapshot.contentVersion + 2,
          contentVersion: snapshot.contentVersion + 3,
        },
        '"emptied"',
      );
      expect(await pack.listCategories()).toEqual(categories);
    });

    it('keeps the lists of the pack when the Patch carries none, as from a backend before them', async () => {
      const pack = writablePack();
      const before = await pack.listCategories();
      const beforeCorrections = await pack.listCorrectionCategories();

      await applyPatch(pack.writer, patchOf({ words: [changed(first)] }), '"no-categories"');

      expect(await pack.listCategories()).toEqual(before);
      expect(await pack.listCorrectionCategories()).toEqual(beforeCorrections);
    });
  });

  it('refuses a Patch that would lower the content version', async () => {
    const pack = writablePack();

    await expect(
      applyPatch(pack.writer, { ...patchOf(), contentVersion: snapshot.contentVersion - 1 }, '"x"'),
    ).rejects.toThrow(/lower/);
    expect((await pack.metadata()).contentVersion).toBe(snapshot.contentVersion);
  });
});

import {
  CategorySchema,
  CorrectionSchema,
  CuratedCollectionSchema,
  IdiomSchema,
  SynonymRowSchema,
  TipSchema,
  type Correction,
  type Aspect,
  type Entry,
  type EntryKind,
  type Gender,
  type Idiom,
  type LiteraryUse,
  type PackMetadata,
  type PartOfSpeech,
  type Rarity,
  type Register,
  type Source,
  type SynonymRow,
  type Tip,
  type Word,
} from '@slovo/contracts';
import type { ContentReadPort } from '@slovo/core';

import { PACK_FORMAT, metadataOf, type MetadataRow } from './pack-layout';

/** The pack format this reader reads, the one this package builds; the app asks for Content updates of it. */
export { PACK_FORMAT } from './pack-layout';
export {
  applyPatch,
  patchStateOf,
  type PackTransaction,
  type PackWriteDatabase,
} from './apply-patch';
export { mediaOf } from './media-rows';

/** A value bound to a `?` placeholder. */
type BindValue = string | number;

/**
 * The slice of an asynchronous SQLite driver the reader needs. expo-sqlite's
 * database matches it as is; other drivers, such as `node:sqlite`, need a thin
 * wrapper.
 */
export interface PackDatabase {
  getAllAsync<T>(sql: string, params: BindValue[]): Promise<T[]>;
}

/** The Core's read port over a compiled Language Pack, plus the pack's metadata. */
export interface PackReader extends ContentReadPort {
  /** Throws when the pack's metadata misses a field or holds an invalid one. */
  metadata(): Promise<PackMetadata>;
}

interface CuratedCollectionRow {
  id: string;
  name: string;
  description: string;
  published_on: string;
  pictogram: string | null;
}

interface CuratedCollectionEntryRow {
  collection_id: string;
  entry_id: string;
}

interface WordRow {
  id: string;
  lemma: string;
  part_of_speech: PartOfSpeech;
  gender: Gender | null;
  category_id: string;
  rarity: Rarity;
  etymology: string | null;
  region: string | null;
  history: string | null;
  origin: string | null;
  illustration: string | null;
  retired: number;
  short_definition: string | null;
  aspect: Aspect | null;
  replaced_by: string | null;
  out_of_game: number;
  subcategory_id: string | null;
}

interface CorrectionRow {
  id: string;
  non_standard_form: string;
  correction_type: string;
  explanation: string;
  example_non_standard: string;
  example_standard: string;
  category_id: string;
  retired: number;
  rarity: number | null;
}

interface LiteraryUseRow {
  text: string;
  author: string;
  work: string;
  author_death_year: number;
  work_year: number | null;
  url: string | null;
}

interface IdiomRow {
  id: string;
  expression: string;
  idiom_type: string;
  etymology: string | null;
  retired: number;
  rarity: number | null;
  out_of_game: number;
}

interface SynonymRowRow {
  id: string;
  dominant: string;
  dominant_word_id: string | null;
  meaning: string;
  example_text: string | null;
  example_author: string | null;
  retired: number;
  rarity: number | null;
}

interface RowMemberRow {
  text: string;
  word_id: string | null;
  shade_note: string | null;
}

interface TipRow {
  id: string;
  title: string;
  non_standard_form: string | null;
  standard_form: string;
  explanation: string;
  example_text: string | null;
  example_author: string | null;
  question_prompt: string;
  right_answer: string;
  retired: number;
  exceptions_explanation: string | null;
  rarity: number | null;
}

interface SourceRow {
  title: string;
  short_name: string | null;
  url: string | null;
  archived_url: string | null;
}

/** The table of each kind of Entry, whose `id` and `retired` columns list its live ids. */
const TABLE_OF_KIND: Readonly<Record<EntryKind, string>> = {
  word: 'words',
  correction: 'corrections',
  idiom: 'idioms',
  synonymRow: 'synonym_rows',
  tip: 'tips',
};

const SQL = {
  categories: 'SELECT id, display_name, description, tone FROM categories ORDER BY position',
  correctionCategories:
    'SELECT id, display_name, description, tone FROM correction_categories ORDER BY position',
  ids: (kind: EntryKind) => `SELECT id FROM ${TABLE_OF_KIND[kind]} WHERE retired = 0 ORDER BY id`,
  /** Only the tables of the kinds with Categories have the column; the port's signature admits only those kinds. */
  idsInCategory: (kind: EntryKind) =>
    `SELECT id FROM ${TABLE_OF_KIND[kind]} WHERE retired = 0 AND category_id = ? ORDER BY id`,
  entryKinds: (list: string) => `SELECT id, kind FROM entries WHERE id IN ${list}`,
  lemmas: 'SELECT id, lemma FROM words WHERE retired = 0 ORDER BY id',
  linkedWordIds: `
    SELECT words.id FROM word_corrections JOIN words ON words.id = word_corrections.word_id
    WHERE word_corrections.correction_id = ? AND words.retired = 0
    ORDER BY words.id
  `,
  linkingSynonymRowIds: `
    SELECT DISTINCT synonym_rows.id FROM synonym_row_members
    JOIN synonym_rows ON synonym_rows.id = synonym_row_members.row_id
    JOIN words ON words.id = synonym_row_members.word_id
    WHERE synonym_row_members.word_id = ? AND synonym_rows.retired = 0 AND words.retired = 0
    ORDER BY synonym_rows.id
  `,
  metadata: 'SELECT key, value FROM metadata',
  curatedCollections:
    'SELECT id, name, description, published_on, pictogram FROM curated_collections ORDER BY id',
  curatedCollectionEntries:
    'SELECT collection_id, entry_id FROM curated_collection_entries ORDER BY collection_id, position',
};

/** Which Words a read takes: a condition on the `words` table and the values it binds. */
interface WordFilter {
  readonly where: string;
  readonly params: BindValue[];
}

const liveWords: WordFilter = { where: 'retired = 0', params: [] };

/** The ids a read of many Entries binds at most, well under SQLite's limit of bound values. */
const IDS_PER_READ = 500;

/** The ids in parts of at most `IDS_PER_READ`, each with the list of placeholders that binds it. */
function inParts(ids: readonly string[]): { readonly list: string; readonly params: string[] }[] {
  const parts = [];
  for (let first = 0; first < ids.length; first += IDS_PER_READ) {
    const params = ids.slice(first, first + IDS_PER_READ);
    parts.push({ list: `(${params.map(() => '?').join(', ')})`, params });
  }
  return parts;
}

/** The parts of the Corrections of the ids, each row with the id of its Correction. */
const correctionParts = (list: string) => ({
  corrections: `SELECT * FROM corrections WHERE id IN ${list} ORDER BY id`,
  equivalents: `SELECT correction_id AS entry_id, text FROM correction_equivalents WHERE correction_id IN ${list} ORDER BY correction_id, position`,
  distractors: `SELECT correction_id AS entry_id, text FROM correction_distractors WHERE correction_id IN ${list} ORDER BY correction_id, position`,
  literaryUses: `SELECT correction_id AS entry_id, text, author, work, author_death_year, work_year, url FROM correction_literary_uses WHERE correction_id IN ${list} ORDER BY correction_id, position`,
  sources: `SELECT entry_id, title, short_name, url, archived_url FROM sources WHERE entry_id IN ${list} ORDER BY entry_id, position`,
});

/** The parts of the Idioms of the ids, each row with the id of its Idiom. */
const idiomParts = (list: string) => ({
  idioms: `SELECT * FROM idioms WHERE id IN ${list} ORDER BY id`,
  definitions: `SELECT idiom_id AS entry_id, text FROM idiom_definitions WHERE idiom_id IN ${list} ORDER BY idiom_id, position`,
  examples: `SELECT idiom_id AS entry_id, text, author FROM idiom_examples WHERE idiom_id IN ${list} ORDER BY idiom_id, position`,
  sources: `SELECT entry_id, title, short_name, url, archived_url FROM sources WHERE entry_id IN ${list} ORDER BY entry_id, position`,
  pools: `SELECT entry_id, other_id FROM entry_distractors WHERE entry_id IN ${list} ORDER BY entry_id, position`,
});

/**
 * The parts of the Synonym Rows of the ids, each row with the id of its
 * Synonym Row. A link to a Word reads back only while the Word is live, so a
 * Word Retired later leaves its dominant or member as plain text.
 */
const synonymRowParts = (list: string) => ({
  rows: `
    SELECT synonym_rows.id, dominant, words.id AS dominant_word_id, meaning, example_text,
      example_author, synonym_rows.retired, synonym_rows.rarity
    FROM synonym_rows
    LEFT JOIN words ON words.id = synonym_rows.dominant_word_id AND words.retired = 0
    WHERE synonym_rows.id IN ${list} ORDER BY synonym_rows.id
  `,
  members: `
    SELECT row_id AS entry_id, text, words.id AS word_id, shade_note
    FROM synonym_row_members
    LEFT JOIN words ON words.id = synonym_row_members.word_id AND words.retired = 0
    WHERE row_id IN ${list} ORDER BY row_id, position
  `,
  stress: `SELECT row_id AS entry_id, member, position FROM synonym_row_stress WHERE row_id IN ${list} ORDER BY row_id, member, position`,
  sources: `SELECT entry_id, title, short_name, url, archived_url FROM sources WHERE entry_id IN ${list} ORDER BY entry_id, position`,
});

/** The parts of the Tips of the ids, each row with the id of its Tip. */
const tipParts = (list: string) => ({
  tips: `SELECT id, title, non_standard_form, standard_form, explanation, example_text, example_author, question_prompt, right_answer, retired, exceptions_explanation, rarity FROM tips WHERE id IN ${list} ORDER BY id`,
  wrongAnswers: `SELECT tip_id AS entry_id, text FROM tip_wrong_answers WHERE tip_id IN ${list} ORDER BY tip_id, position`,
  exceptionWords: `SELECT tip_id AS entry_id, text FROM tip_exception_words WHERE tip_id IN ${list} ORDER BY tip_id, position`,
  sources: `SELECT entry_id, title, short_name, url, archived_url FROM sources WHERE entry_id IN ${list} ORDER BY entry_id, position`,
});

/**
 * The tables that hold the parts of a Word, each row with the id of its Word,
 * read for every Word the filter takes in one query per table.
 */
const wordParts = (where: string) => {
  const ofTheWords = `IN (SELECT id FROM words WHERE ${where})`;
  return {
    words: `SELECT * FROM words WHERE ${where} ORDER BY id`,
    stress: `SELECT word_id, position FROM word_stress WHERE word_id ${ofTheWords} ORDER BY word_id, position`,
    definitions: `SELECT word_id, text FROM definitions WHERE word_id ${ofTheWords} ORDER BY word_id, position`,
    examples: `SELECT word_id, text, author FROM examples WHERE word_id ${ofTheWords} ORDER BY word_id, position`,
    relatedWords: `SELECT word_id, relation, text FROM related_words WHERE word_id ${ofTheWords} ORDER BY word_id, relation, position`,
    registers: `SELECT word_id, register FROM word_registers WHERE word_id ${ofTheWords} ORDER BY word_id, position`,
    sources: `SELECT entry_id AS word_id, title, short_name, url, archived_url FROM sources WHERE entry_id ${ofTheWords} ORDER BY entry_id, position`,
    links: `SELECT word_id, correction_id FROM word_corrections WHERE word_id ${ofTheWords} ORDER BY word_id, position`,
    pools: `SELECT entry_id AS word_id, other_id FROM entry_distractors WHERE entry_id ${ofTheWords} ORDER BY entry_id, position`,
  };
};

/** Rows by the id of their Entry, each Entry's in the order they came. */
function grouped<T>(rows: readonly T[], idOf: (row: T) => string): ReadonlyMap<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(idOf(row));
    if (group === undefined) groups.set(idOf(row), [row]);
    else group.push(row);
  }
  return groups;
}

/** Rows by the id of their Word. */
const byWord = <T extends { word_id: string }>(rows: readonly T[]) =>
  grouped(rows, (row) => row.word_id);

/** Rows by the id of their Entry, for the kinds whose parts name it `entry_id`. */
const byEntry = <T extends { entry_id: string }>(rows: readonly T[]) =>
  grouped(rows, (row) => row.entry_id);

const sourceOf = ({ title, short_name, url, archived_url }: SourceRow): Source => ({
  title,
  ...(short_name === null ? {} : { shortName: short_name }),
  ...(url === null ? {} : { url }),
  ...(archived_url === null ? {} : { archivedUrl: archived_url }),
});

/** A Word's or an Idiom's Distractor pool as the pack keeps it, none when it has none (ADR 0232). */
const poolOf = (rows: readonly { other_id: string }[] | undefined) =>
  rows === undefined ? {} : { distractorIds: rows.map((row) => row.other_id) };

const literaryUseOf = (row: LiteraryUseRow): LiteraryUse => ({
  text: row.text,
  author: row.author,
  work: row.work,
  authorDeathYear: row.author_death_year,
  ...(row.work_year === null ? {} : { workYear: row.work_year }),
  ...(row.url === null ? {} : { url: row.url }),
});

/** How many Words are made of their rows before the app gets its turn: about 10 ms of work on a slow phone. */
const WORDS_PER_SLICE = 250;

/**
 * Reads a compiled Language Pack through any SQLite driver. This is the only
 * code that reads the pack layout: the Node reader and the mobile shell both
 * go through it. Free of Node APIs, so the mobile shell can bundle it.
 *
 * With `pause`, it is awaited after every `WORDS_PER_SLICE` Words made of
 * their rows, so the app draws and answers taps while every Word is read;
 * without it, as in tools and tests, they are made in one piece.
 */
export function createPackReader(
  db: PackDatabase,
  { pause }: { pause?: (() => Promise<void>) | undefined } = {},
): PackReader {
  /** One text column of every matching row. */
  async function column(sql: string, params: BindValue[], name: string): Promise<string[]> {
    const rows = await db.getAllAsync<Record<string, string>>(sql, params);
    return rows.map((row) => String(row[name]));
  }

  /** The Words the filter takes, in id order, each with all its parts. */
  async function readWords({ where, params }: WordFilter): Promise<Word[]> {
    const sql = wordParts(where);
    type WithWordId<T> = T & { word_id: string };
    const [rows, stress, definitions, examples, related, registers, wordSources, links, pools] =
      await Promise.all([
        db.getAllAsync<WordRow>(sql.words, params),
        db.getAllAsync<WithWordId<{ position: number }>>(sql.stress, params).then(byWord),
        db.getAllAsync<WithWordId<{ text: string }>>(sql.definitions, params).then(byWord),
        db
          .getAllAsync<WithWordId<{ text: string; author: string | null }>>(sql.examples, params)
          .then(byWord),
        db
          .getAllAsync<WithWordId<{ relation: string; text: string }>>(sql.relatedWords, params)
          .then(byWord),
        db.getAllAsync<WithWordId<{ register: Register }>>(sql.registers, params).then(byWord),
        db.getAllAsync<WithWordId<SourceRow>>(sql.sources, params).then(byWord),
        db.getAllAsync<WithWordId<{ correction_id: string }>>(sql.links, params).then(byWord),
        db.getAllAsync<WithWordId<{ other_id: string }>>(sql.pools, params).then(byWord),
      ]);
    const wordOf = (row: WordRow): Word => {
      const relatedOf = (relation: string) =>
        (related.get(row.id) ?? []).filter((r) => r.relation === relation).map((r) => r.text);
      const [primaryDefinition, ...extraDefinitions] = (definitions.get(row.id) ?? []).map(
        (r) => r.text,
      );
      if (primaryDefinition === undefined) {
        throw new Error(`The pack holds no Definition of the Word ${row.id}`);
      }
      // Not parsed again: the build and the backend parse every Word before a pack or a Patch
      // holds it, and on a slow phone a second parse of them all takes six seconds of each launch.
      return {
        kind: 'word',
        id: row.id,
        lemma: row.lemma,
        stress: (stress.get(row.id) ?? []).map((r) => r.position),
        partOfSpeech: row.part_of_speech,
        ...(row.gender === null ? {} : { gender: row.gender }),
        ...(row.aspect === null ? {} : { aspect: row.aspect }),
        primaryDefinition,
        ...(row.short_definition === null ? {} : { shortDefinition: row.short_definition }),
        ...(row.replaced_by === null ? {} : { replacedBy: row.replaced_by }),
        extraDefinitions,
        examples: (examples.get(row.id) ?? []).map(({ text, author }) =>
          author === null ? { text } : { text, author },
        ),
        synonyms: relatedOf('synonym'),
        antonyms: relatedOf('antonym'),
        ...(row.etymology === null ? {} : { etymology: row.etymology }),
        registers: (registers.get(row.id) ?? []).map((r) => r.register),
        ...(row.region === null ? {} : { region: row.region }),
        ...(row.history === null ? {} : { history: row.history }),
        ...(row.origin === null ? {} : { origin: row.origin }),
        ...(row.illustration === null ? {} : { illustration: row.illustration }),
        categoryId: row.category_id,
        ...(row.subcategory_id === null ? {} : { subcategoryId: row.subcategory_id }),
        rarity: row.rarity,
        sources: (wordSources.get(row.id) ?? []).map(sourceOf),
        correctionIds: (links.get(row.id) ?? []).map((r) => r.correction_id),
        ...poolOf(pools.get(row.id)),
        outOfGame: row.out_of_game === 1,
        retired: row.retired === 1,
      };
    };
    const words: Word[] = [];
    for (const row of rows) {
      if (pause !== undefined && words.length > 0 && words.length % WORDS_PER_SLICE === 0) {
        await pause();
      }
      words.push(wordOf(row));
    }
    return words;
  }

  /** The Words of the ids, in id order within each part of `IDS_PER_READ`. */
  async function readWordsOf(ids: readonly string[]): Promise<Word[]> {
    const parts = await Promise.all(
      inParts(ids).map(({ list, params }) => readWords({ where: `id IN ${list}`, params })),
    );
    return parts.flat();
  }

  type WithEntryId<T> = T & { entry_id: string };

  /** The rarity field of an Entry other than a Word: none while the editor has not written one (ADR 0217). */
  const rarityOf = ({ rarity }: { rarity: number | null }) => (rarity === null ? {} : { rarity });

  /** A Correction's own Distractors as the pack keeps them, none when it has none. */
  const distractorsOf = (rows: readonly { text: string }[] | undefined) =>
    rows === undefined ? {} : { distractors: rows.map(({ text }) => text) };

  /** The Idioms of the ids, each with all its parts, five queries per `IDS_PER_READ`. */
  async function readIdioms(ids: readonly string[]): Promise<Idiom[]> {
    const parts = await Promise.all(
      inParts(ids).map(async ({ list, params }) => {
        const sql = idiomParts(list);
        const [rows, definitions, examples, idiomSources, pools] = await Promise.all([
          db.getAllAsync<IdiomRow>(sql.idioms, params),
          db.getAllAsync<WithEntryId<{ text: string }>>(sql.definitions, params).then(byEntry),
          db
            .getAllAsync<WithEntryId<{ text: string; author: string | null }>>(sql.examples, params)
            .then(byEntry),
          db.getAllAsync<WithEntryId<SourceRow>>(sql.sources, params).then(byEntry),
          db.getAllAsync<WithEntryId<{ other_id: string }>>(sql.pools, params).then(byEntry),
        ]);
        return rows.map((row) => {
          const [primaryDefinition, ...extraDefinitions] = (definitions.get(row.id) ?? []).map(
            (r) => r.text,
          );
          // Parsing checks the pack against the contracts and types the Idiom.
          return IdiomSchema.parse({
            id: row.id,
            expression: row.expression,
            idiomType: row.idiom_type,
            primaryDefinition,
            extraDefinitions,
            examples: (examples.get(row.id) ?? []).map(({ text, author }) =>
              author === null ? { text } : { text, author },
            ),
            ...(row.etymology === null ? {} : { etymology: row.etymology }),
            sources: (idiomSources.get(row.id) ?? []).map(sourceOf),
            ...poolOf(pools.get(row.id)),
            ...rarityOf(row),
            outOfGame: row.out_of_game === 1,
            retired: row.retired === 1,
          });
        });
      }),
    );
    return parts.flat();
  }

  /** The Corrections of the ids, each with all its parts, five queries per `IDS_PER_READ`. */
  async function readCorrections(ids: readonly string[]): Promise<Correction[]> {
    const parts = await Promise.all(
      inParts(ids).map(async ({ list, params }) => {
        const sql = correctionParts(list);
        const [rows, equivalents, distractors, literaryUses, correctionSources] = await Promise.all(
          [
            db.getAllAsync<CorrectionRow>(sql.corrections, params),
            db.getAllAsync<WithEntryId<{ text: string }>>(sql.equivalents, params).then(byEntry),
            db.getAllAsync<WithEntryId<{ text: string }>>(sql.distractors, params).then(byEntry),
            db.getAllAsync<WithEntryId<LiteraryUseRow>>(sql.literaryUses, params).then(byEntry),
            db.getAllAsync<WithEntryId<SourceRow>>(sql.sources, params).then(byEntry),
          ],
        );
        return rows.map((row) =>
          // Parsing checks the pack against the contracts and types the Correction.
          CorrectionSchema.parse({
            id: row.id,
            nonStandardForm: row.non_standard_form,
            correctionType: row.correction_type,
            standardEquivalents: (equivalents.get(row.id) ?? []).map((r) => r.text),
            explanation: row.explanation,
            examplePair: { nonStandard: row.example_non_standard, standard: row.example_standard },
            categoryId: row.category_id,
            sources: (correctionSources.get(row.id) ?? []).map(sourceOf),
            literaryUses: (literaryUses.get(row.id) ?? []).map(literaryUseOf),
            ...distractorsOf(distractors.get(row.id)),
            ...rarityOf(row),
            retired: row.retired === 1,
          }),
        );
      }),
    );
    return parts.flat();
  }

  /** The Synonym Rows of the ids, each with all its parts, four queries per `IDS_PER_READ`. */
  async function readSynonymRows(ids: readonly string[]): Promise<SynonymRow[]> {
    const parts = await Promise.all(
      inParts(ids).map(async ({ list, params }) => {
        const sql = synonymRowParts(list);
        const [rows, members, stress, rowSources] = await Promise.all([
          db.getAllAsync<SynonymRowRow>(sql.rows, params),
          db.getAllAsync<WithEntryId<RowMemberRow>>(sql.members, params).then(byEntry),
          db
            .getAllAsync<WithEntryId<{ member: number; position: number }>>(sql.stress, params)
            .then(byEntry),
          db.getAllAsync<WithEntryId<SourceRow>>(sql.sources, params).then(byEntry),
        ]);
        return rows.map((row) => {
          const stressOf = (member: number) =>
            (stress.get(row.id) ?? []).filter((r) => r.member === member).map((r) => r.position);
          const linked = (wordId: string | null) => (wordId === null ? {} : { wordId });
          // Parsing checks the pack against the contracts and types the Synonym Row.
          return SynonymRowSchema.parse({
            id: row.id,
            dominant: { text: row.dominant, stress: stressOf(0), ...linked(row.dominant_word_id) },
            meaning: row.meaning,
            members: (members.get(row.id) ?? []).map((member, position) => ({
              text: member.text,
              stress: stressOf(position + 1),
              ...linked(member.word_id),
              ...(member.shade_note === null ? {} : { shadeNote: member.shade_note }),
            })),
            ...(row.example_text === null
              ? {}
              : {
                  example:
                    row.example_author === null
                      ? { text: row.example_text }
                      : { text: row.example_text, author: row.example_author },
                }),
            sources: (rowSources.get(row.id) ?? []).map(sourceOf),
            ...rarityOf(row),
            retired: row.retired === 1,
          });
        });
      }),
    );
    return parts.flat();
  }

  /** The Tips of the ids, each with all its parts, four queries per `IDS_PER_READ`. */
  async function readTips(ids: readonly string[]): Promise<Tip[]> {
    const parts = await Promise.all(
      inParts(ids).map(async ({ list, params }) => {
        const sql = tipParts(list);
        const [tips, wrongAnswers, exceptionWords, tipSources] = await Promise.all([
          db.getAllAsync<TipRow>(sql.tips, params),
          db.getAllAsync<WithEntryId<{ text: string }>>(sql.wrongAnswers, params).then(byEntry),
          db.getAllAsync<WithEntryId<{ text: string }>>(sql.exceptionWords, params).then(byEntry),
          db.getAllAsync<WithEntryId<SourceRow>>(sql.sources, params).then(byEntry),
        ]);
        // Parsing checks the pack against the contracts and types the Tip.
        return tips.map((tip) =>
          TipSchema.parse({
            id: tip.id,
            title: tip.title,
            ...(tip.non_standard_form === null ? {} : { nonStandardForm: tip.non_standard_form }),
            standardForm: tip.standard_form,
            explanation: tip.explanation,
            ...(tip.example_text === null
              ? {}
              : {
                  example:
                    tip.example_author === null
                      ? { text: tip.example_text }
                      : { text: tip.example_text, author: tip.example_author },
                }),
            ...(tip.exceptions_explanation === null
              ? {}
              : {
                  exceptions: {
                    explanation: tip.exceptions_explanation,
                    words: (exceptionWords.get(tip.id) ?? []).map(({ text }) => text),
                  },
                }),
            sources: (tipSources.get(tip.id) ?? []).map(sourceOf),
            gameQuestion: {
              prompt: tip.question_prompt,
              rightAnswer: tip.right_answer,
              wrongAnswers: (wrongAnswers.get(tip.id) ?? []).map(({ text }) => text),
            },
            ...rarityOf(tip),
            retired: tip.retired === 1,
          }),
        );
      }),
    );
    return parts.flat();
  }

  /** How to read the Entries of each kind by id. */
  const readOfKind: Record<EntryKind, (ids: readonly string[]) => Promise<Entry[]>> = {
    word: readWordsOf,
    correction: readCorrections,
    idiom: readIdioms,
    synonymRow: readSynonymRows,
    tip: readTips,
  };

  /**
   * The Entries of the ids, whatever their kind: the `entries` table says
   * each id's kind in one query per `IDS_PER_READ`, then each kind present is
   * read at once. A row the contracts refuse throws for the whole call: a
   * pack that breaks its format is broken, not partly readable.
   */
  async function readEntries(ids: readonly string[]): Promise<Entry[]> {
    const kinds = await Promise.all(
      inParts(ids).map(({ list, params }) =>
        db.getAllAsync<{ id: string; kind: EntryKind }>(SQL.entryKinds(list), params),
      ),
    );
    const idsOfKind = new Map<EntryKind, string[]>();
    for (const { id, kind } of kinds.flat()) {
      const ofKind = idsOfKind.get(kind);
      if (ofKind === undefined) idsOfKind.set(kind, [id]);
      else ofKind.push(id);
    }
    const parts = await Promise.all(
      [...idsOfKind].map(([kind, ofKind]) => readOfKind[kind](ofKind)),
    );
    return parts.flat();
  }

  /** The Categories of one list, in the pack's order. */
  async function readCategories(sql: string) {
    const rows = await db.getAllAsync<{
      id: string;
      display_name: string;
      description: string;
      tone: string;
    }>(sql, []);
    // Parsing checks the pack against the contracts and types the Category.
    return rows.map(({ id, display_name, description, tone }) =>
      CategorySchema.parse({ id, displayName: display_name, description, tone }),
    );
  }

  return {
    listCategories: () => readCategories(SQL.categories),
    listCorrectionCategories: () => readCategories(SQL.correctionCategories),
    listSubcategoriesWithWords: () =>
      db.getAllAsync<{ categoryId: string; subcategoryId: string }>(
        `SELECT DISTINCT category_id AS categoryId, subcategory_id AS subcategoryId FROM words
         WHERE retired = 0 AND subcategory_id IS NOT NULL`,
        [],
      ),
    listIds: (kind: EntryKind, categoryId?: string) =>
      categoryId === undefined
        ? column(SQL.ids(kind), [], 'id')
        : column(SQL.idsInCategory(kind), [categoryId], 'id'),
    listWords: () => readWords(liveWords),
    listLemmas: () => db.getAllAsync<{ id: string; lemma: string }>(SQL.lemmas, []),
    getEntries: readEntries,
    listLinkedWordIds: (correctionId) => column(SQL.linkedWordIds, [correctionId], 'id'),
    listLinkingSynonymRowIds: (wordId) => column(SQL.linkingSynonymRowIds, [wordId], 'id'),
    listReplacedWords: () =>
      db.getAllAsync<{ id: string; replacedBy: string }>(
        `SELECT words.id, words.replaced_by AS replacedBy FROM words
         JOIN words AS replacing ON replacing.id = words.replaced_by
         WHERE words.retired = 1`,
        [],
      ),
    listCuratedCollections: async () => {
      const [collections, entries] = await Promise.all([
        db.getAllAsync<CuratedCollectionRow>(SQL.curatedCollections, []),
        db.getAllAsync<CuratedCollectionEntryRow>(SQL.curatedCollectionEntries, []),
      ]);
      const entryIds = grouped(entries, (row) => row.collection_id);
      return collections.map((row) =>
        CuratedCollectionSchema.parse({
          id: row.id,
          name: row.name,
          description: row.description,
          publishedOn: row.published_on,
          entryIds: (entryIds.get(row.id) ?? []).map((entry) => entry.entry_id),
          ...(row.pictogram === null ? {} : { pictogram: row.pictogram }),
        }),
      );
    },
    metadata: async () => metadataOf(await db.getAllAsync<MetadataRow>(SQL.metadata, [])),
  };
}

/** The Edition each part of the running app says it belongs to. */
export interface AppEditions {
  /** The Edition whose config and strings the JavaScript bundle was built with. */
  readonly bundle: string;
  /**
   * The Edition in the native app's config. Absent when the build does not
   * report one; the other two are still compared.
   */
  readonly native: string | undefined;
}

export type PackOpening =
  | { readonly ok: true; readonly reader: PackReader; readonly metadata: PackMetadata }
  | { readonly ok: false; readonly reason: string };

/**
 * Opens a compiled Language Pack for the running app, with the metadata it
 * read. It refuses a pack of another pack format than the one this app reads,
 * a pack of that format built before the Word's Short Definition column, which
 * a Patch could not be applied to (ADR 0211), or before its aspect column
 * or the Correction's Distractors table (ADR 0228), or before the Words'
 * and Idioms' `out_of_game` column (ADR 0232), or before the Word's
 * `subcategory_id` column (ADR 0239),
 * and when the native app, the JavaScript bundle and the pack are not all of
 * one Edition, e.g. a development client built for one Edition that Metro
 * serves another to. It throws when the pack's metadata is broken. The
 * `options` are the reader's (`createPackReader`).
 */
export async function openPack(
  db: PackDatabase,
  app: AppEditions,
  options?: Parameters<typeof createPackReader>[1],
): Promise<PackOpening> {
  const reader = createPackReader(db, options);
  const metadata = await reader.metadata();
  const { editionId, packFormat } = metadata;
  if (packFormat !== PACK_FORMAT) {
    return {
      ok: false,
      reason: `The Language Pack has pack format ${String(packFormat)}; this app reads pack format ${String(PACK_FORMAT)}. Rebuild the Language Pack.`,
    };
  }
  const shortDefinition = await db.getAllAsync<{ name: string }>(
    "SELECT name FROM pragma_table_info('words') WHERE name = 'short_definition'",
    [],
  );
  if (shortDefinition.length === 0) {
    return {
      ok: false,
      reason:
        'The Language Pack was built before the Short Definition: its Words have no short_definition column. Rebuild the Language Pack.',
    };
  }
  const replacedBy = await db.getAllAsync<{ name: string }>(
    "SELECT name FROM pragma_table_info('words') WHERE name = 'replaced_by'",
    [],
  );
  if (replacedBy.length === 0) {
    return {
      ok: false,
      reason:
        'The Language Pack was built before a Retired Word named the Word that replaces it: its Words have no replaced_by column. Rebuild the Language Pack.',
    };
  }
  const aspect = await db.getAllAsync<{ name: string }>(
    "SELECT name FROM pragma_table_info('words') WHERE name = 'aspect'",
    [],
  );
  if (aspect.length === 0) {
    return {
      ok: false,
      reason:
        "The Language Pack was built before a verb's aspect: its Words have no aspect column. Rebuild the Language Pack.",
    };
  }
  const subcategory = await db.getAllAsync<{ name: string }>(
    "SELECT name FROM pragma_table_info('words') WHERE name = 'subcategory_id'",
    [],
  );
  if (subcategory.length === 0) {
    return {
      ok: false,
      reason:
        "The Language Pack was built before a Word's Subcategory: its Words have no subcategory_id column. Rebuild the Language Pack.",
    };
  }
  for (const table of ['corrections', 'idioms', 'synonym_rows', 'tips']) {
    const rarity = await db.getAllAsync<{ name: string }>(
      `SELECT name FROM pragma_table_info('${table}') WHERE name = 'rarity'`,
      [],
    );
    if (rarity.length === 0) {
      return {
        ok: false,
        reason: `The Language Pack was built before every kind of Entry had a rarity: its ${table} have no rarity column. Rebuild the Language Pack.`,
      };
    }
  }
  const distractors = await db.getAllAsync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'correction_distractors'",
    [],
  );
  if (distractors.length === 0) {
    return {
      ok: false,
      reason:
        "The Language Pack was built before a Correction's own Distractors: it has no correction_distractors table. Rebuild the Language Pack.",
    };
  }
  const pools = await db.getAllAsync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'entry_distractors'",
    [],
  );
  if (pools.length === 0) {
    return {
      ok: false,
      reason:
        'The Language Pack was built before Distractor pools: it has no entry_distractors table. Rebuild the Language Pack.',
    };
  }
  for (const table of ['words', 'idioms']) {
    const outOfGame = await db.getAllAsync<{ name: string }>(
      `SELECT name FROM pragma_table_info('${table}') WHERE name = 'out_of_game'`,
      [],
    );
    if (outOfGame.length === 0) {
      return {
        ok: false,
        reason: `The Language Pack was built before an Entry could be kept out of the games: its ${table} have no out_of_game column. Rebuild the Language Pack.`,
      };
    }
  }
  const { bundle, native } = app;
  if ([native, editionId].every((id) => id === undefined || id === bundle)) {
    return { ok: true, reader, metadata };
  }
  const nativeDescription = native === undefined ? 'not reported' : `"${native}"`;
  return {
    ok: false,
    reason: `The app mixes Editions (native app: ${nativeDescription}, JavaScript bundle: "${bundle}", Language Pack: "${editionId}"). Rebuild the Language Pack and the native app for one Edition.`,
  };
}

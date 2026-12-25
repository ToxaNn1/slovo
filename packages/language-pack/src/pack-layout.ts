import {
  PackMetadataSchema,
  type Category,
  type Correction,
  type CrosswordDay,
  type CuratedCollection,
  type Idiom,
  type PackMetadata,
  type SynonymRow,
  type Tip,
  type Word,
} from '@slovo/contracts';

/**
 * The SQLite layout of a Language Pack. It is internal to this package: the
 * mobile shell and tests read packs through the Core's content read port.
 */
export const PACK_SCHEMA = `
CREATE TABLE metadata (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  description TEXT NOT NULL,
  tone TEXT NOT NULL CHECK (tone IN ('loud', 'quiet')),
  position INTEGER NOT NULL
) WITHOUT ROWID;

-- The Categories of Corrections, a list apart from the Words'.
CREATE TABLE correction_categories (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  description TEXT NOT NULL,
  tone TEXT NOT NULL CHECK (tone IN ('loud', 'quiet')),
  position INTEGER NOT NULL
) WITHOUT ROWID;

-- Every Entry, whatever its kind.
CREATE TABLE entries (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('word', 'correction', 'idiom', 'synonymRow', 'tip'))
) WITHOUT ROWID;

CREATE TABLE words (
  id TEXT PRIMARY KEY REFERENCES entries (id),
  lemma TEXT NOT NULL,
  part_of_speech TEXT NOT NULL,
  gender TEXT,
  category_id TEXT NOT NULL REFERENCES categories (id),
  rarity INTEGER NOT NULL,
  etymology TEXT,
  region TEXT,
  history TEXT,
  origin TEXT,
  illustration TEXT,
  retired INTEGER NOT NULL,
  -- 1 when the Word's text changed since its Recordings; no app reads it yet.
  needs_new_recording INTEGER NOT NULL DEFAULT 0,
  -- The Word's Short Definition (ADR 0211); a build before it never reads the column.
  short_definition TEXT,
  -- The Word that replaces a Retired Word (ADR 0214); a build before it never reads the column.
  replaced_by TEXT,
  -- A verb's aspect; a build before it never reads the column.
  aspect TEXT,
  -- 1 when the editor keeps the Word out of every game (ADR 0232); a build before it never reads
  -- or writes the column, so a Word it writes stays in.
  out_of_game INTEGER NOT NULL DEFAULT 0,
  -- The Word's Subcategory within its Category (ADR 0238); a build before it neither reads nor
  -- writes the column.
  subcategory_id TEXT
) WITHOUT ROWID;

-- The live Words of a Category, read once per Category of the Mix. The primary
-- key id rides along in every entry, so the read never touches the table.
CREATE INDEX words_by_category ON words (category_id, retired);

CREATE TABLE word_stress (
  word_id TEXT NOT NULL REFERENCES words (id),
  position INTEGER NOT NULL,
  PRIMARY KEY (word_id, position)
) WITHOUT ROWID;

-- Position 0 is the primary Definition, the rest are extra Definitions.
CREATE TABLE definitions (
  word_id TEXT NOT NULL REFERENCES words (id),
  position INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (word_id, position)
) WITHOUT ROWID;

CREATE TABLE examples (
  word_id TEXT NOT NULL REFERENCES words (id),
  position INTEGER NOT NULL,
  text TEXT NOT NULL,
  author TEXT,
  PRIMARY KEY (word_id, position)
) WITHOUT ROWID;

-- Synonyms and antonyms.
CREATE TABLE related_words (
  word_id TEXT NOT NULL REFERENCES words (id),
  relation TEXT NOT NULL CHECK (relation IN ('synonym', 'antonym')),
  position INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (word_id, relation, position)
) WITHOUT ROWID;

CREATE TABLE word_registers (
  word_id TEXT NOT NULL REFERENCES words (id),
  position INTEGER NOT NULL,
  register TEXT NOT NULL,
  PRIMARY KEY (word_id, position)
) WITHOUT ROWID;

CREATE TABLE corrections (
  id TEXT PRIMARY KEY REFERENCES entries (id),
  non_standard_form TEXT NOT NULL,
  correction_type TEXT NOT NULL,
  explanation TEXT NOT NULL,
  example_non_standard TEXT NOT NULL,
  example_standard TEXT NOT NULL,
  category_id TEXT NOT NULL REFERENCES correction_categories (id),
  retired INTEGER NOT NULL,
  -- The editor's rarity (ADR 0217); none until it is written, and a build before it never reads the column.
  rarity INTEGER
) WITHOUT ROWID;

-- Position 0 is the main standard equivalent.
CREATE TABLE correction_equivalents (
  correction_id TEXT NOT NULL REFERENCES corrections (id),
  position INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (correction_id, position)
) WITHOUT ROWID;

-- A Correction's own Distractors, three or none (ADR 0228); a build before it never reads the table.
CREATE TABLE correction_distractors (
  correction_id TEXT NOT NULL REFERENCES corrections (id),
  position INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (correction_id, position)
) WITHOUT ROWID;

-- Real uses of a Correction's standard form in literature, in the card's order.
CREATE TABLE correction_literary_uses (
  correction_id TEXT NOT NULL REFERENCES corrections (id),
  position INTEGER NOT NULL,
  text TEXT NOT NULL,
  author TEXT NOT NULL,
  work TEXT NOT NULL,
  author_death_year INTEGER NOT NULL,
  work_year INTEGER,
  url TEXT,
  PRIMARY KEY (correction_id, position)
) WITHOUT ROWID;

-- A Word links the Corrections it is the standard form for.
CREATE TABLE word_corrections (
  word_id TEXT NOT NULL REFERENCES words (id),
  position INTEGER NOT NULL,
  correction_id TEXT NOT NULL REFERENCES corrections (id),
  PRIMARY KEY (word_id, position)
) WITHOUT ROWID;

CREATE INDEX word_corrections_by_correction ON word_corrections (correction_id, word_id);

-- A Word's or an Idiom's Distractor pool, 3 to 10 other Entries of its kind or none (ADR 0232);
-- an id may name an Entry Retired since, which the Core drops. A build before it never reads the table.
CREATE TABLE entry_distractors (
  entry_id TEXT NOT NULL REFERENCES entries (id),
  position INTEGER NOT NULL,
  other_id TEXT NOT NULL,
  PRIMARY KEY (entry_id, position)
) WITHOUT ROWID;

CREATE TABLE idioms (
  id TEXT PRIMARY KEY REFERENCES entries (id),
  expression TEXT NOT NULL,
  idiom_type TEXT NOT NULL,
  etymology TEXT,
  retired INTEGER NOT NULL,
  -- The editor's rarity (ADR 0217); none until it is written, and a build before it never reads the column.
  rarity INTEGER,
  -- 1 when the editor keeps the Idiom out of every game (ADR 0232), as the Word's column.
  out_of_game INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;

-- Position 0 is the primary Definition, the rest are extra Definitions.
CREATE TABLE idiom_definitions (
  idiom_id TEXT NOT NULL REFERENCES idioms (id),
  position INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (idiom_id, position)
) WITHOUT ROWID;

CREATE TABLE idiom_examples (
  idiom_id TEXT NOT NULL REFERENCES idioms (id),
  position INTEGER NOT NULL,
  text TEXT NOT NULL,
  author TEXT,
  PRIMARY KEY (idiom_id, position)
) WITHOUT ROWID;

CREATE TABLE synonym_rows (
  id TEXT PRIMARY KEY REFERENCES entries (id),
  dominant TEXT NOT NULL,
  dominant_word_id TEXT REFERENCES words (id),
  meaning TEXT NOT NULL,
  example_text TEXT,
  example_author TEXT,
  retired INTEGER NOT NULL,
  -- The editor's rarity (ADR 0217); none until it is written, and a build before it never reads the column.
  rarity INTEGER
) WITHOUT ROWID;

-- The members of a Synonym Row, in the card's order.
CREATE TABLE synonym_row_members (
  row_id TEXT NOT NULL REFERENCES synonym_rows (id),
  position INTEGER NOT NULL,
  text TEXT NOT NULL,
  word_id TEXT REFERENCES words (id),
  shade_note TEXT,
  PRIMARY KEY (row_id, position)
) WITHOUT ROWID;

-- The Synonym Rows of a Word card, found by the member's Word.
CREATE INDEX synonym_row_members_by_word ON synonym_row_members (word_id);

-- The Stress of a Synonym Row's words: member 0 is the dominant, member n
-- the member at position n - 1.
CREATE TABLE synonym_row_stress (
  row_id TEXT NOT NULL REFERENCES synonym_rows (id),
  member INTEGER NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (row_id, member, position)
) WITHOUT ROWID;

CREATE TABLE tips (
  id TEXT PRIMARY KEY REFERENCES entries (id),
  title TEXT NOT NULL,
  non_standard_form TEXT,
  standard_form TEXT NOT NULL,
  explanation TEXT NOT NULL,
  example_text TEXT,
  example_author TEXT,
  question_prompt TEXT NOT NULL,
  right_answer TEXT NOT NULL,
  retired INTEGER NOT NULL,
  exceptions_explanation TEXT,
  -- The editor's rarity (ADR 0217); none until it is written, and a build before it never reads the column.
  rarity INTEGER
) WITHOUT ROWID;

-- The wrong answers of a Tip's Game question, in order.
CREATE TABLE tip_wrong_answers (
  tip_id TEXT NOT NULL REFERENCES tips (id),
  position INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (tip_id, position)
) WITHOUT ROWID;

-- The words of a Tip's exceptions, in order; a Tip with exceptions has at least one.
CREATE TABLE tip_exception_words (
  tip_id TEXT NOT NULL REFERENCES tips (id),
  position INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (tip_id, position)
) WITHOUT ROWID;

-- The Daily Crossword, a row per word of a day. A day keeps the
-- answer and clue it was made with, so a later edit of its Entry never changes it.
CREATE TABLE crossword_words (
  date TEXT NOT NULL,
  position INTEGER NOT NULL,
  entry_id TEXT NOT NULL REFERENCES entries (id),
  answer TEXT NOT NULL,
  clue TEXT NOT NULL,
  start_row INTEGER NOT NULL,
  start_column INTEGER NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('across', 'down')),
  PRIMARY KEY (date, position)
) WITHOUT ROWID;

-- The Curated Collections of the Dashboard's «SLOVO пропонує» rail; pictogram is the id of the Category whose pictogram the tile draws.
CREATE TABLE curated_collections (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  published_on TEXT NOT NULL,
  pictogram TEXT
) WITHOUT ROWID;

-- The Entries of a Curated Collection, in its order.
CREATE TABLE curated_collection_entries (
  collection_id TEXT NOT NULL REFERENCES curated_collections (id),
  position INTEGER NOT NULL,
  entry_id TEXT NOT NULL REFERENCES entries (id),
  PRIMARY KEY (collection_id, position)
) WITHOUT ROWID;

-- Keyed by Entry id, so every kind of Entry records its sources here.
CREATE TABLE sources (
  entry_id TEXT NOT NULL REFERENCES entries (id),
  position INTEGER NOT NULL,
  title TEXT NOT NULL,
  short_name TEXT,
  url TEXT,
  archived_url TEXT,
  PRIMARY KEY (entry_id, position)
) WITHOUT ROWID;

-- The live Recordings of the Words, as the snapshot and the Patches bring
-- them (ADR 0099): a retired row leaves the table. The file in the Media Store
-- is named by the Word id and the hash; the metadata key media_base holds its
-- URL root.
CREATE TABLE media_recordings (
  word_id TEXT NOT NULL,
  narrator_voice TEXT NOT NULL,
  recording_kind TEXT NOT NULL,
  hash TEXT NOT NULL,
  size INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  PRIMARY KEY (word_id, narrator_voice, recording_kind, hash)
) WITHOUT ROWID;

-- The live Illustrations of the Words, as media_recordings holds Recordings.
CREATE TABLE media_illustrations (
  word_id TEXT NOT NULL,
  hash TEXT NOT NULL,
  size INTEGER NOT NULL,
  PRIMARY KEY (word_id, hash)
) WITHOUT ROWID;
`;

/**
 * The pack format this package builds: the number of the SQLite layout above.
 * It rises only when the layout changes in a way an older app can't read (a
 * table or column it reads removed, renamed or given another meaning, or a
 * new value of a closed set in the contracts, which its contract check
 * refuses); content changes and additions it ignores never raise it. Format 2
 * keeps format 1's layout and admits the Correction Types of 0.8.7; format 3
 * keeps it too, adding only the Idiom tables (`idioms`, `idiom_definitions`
 * and `idiom_examples`), the kind `'idiom'` and the Word's region column, and
 * admits the Idioms and the Word's region of 0.8.8; format 4 keeps format 3's
 * layout and admits what 0.8.10 adds to the closed sets and fields, such as
 * the table `correction_categories`, the Correction's category column, the
 * Word's history column and the table `correction_literary_uses`; format 5
 * keeps format 4's layout, adding only the Synonym Row tables
 * (`synonym_rows`, `synonym_row_members` and `synonym_row_stress`), the Tip
 * tables (`tips` and `tip_wrong_answers`) and the kinds `'synonymRow'` and
 * `'tip'`, and admits the Synonym Rows and Tips of 0.8.11; format 6
 * keeps format 5's layout, adding only the Word's origin column and the table
 * `crossword_words`, and admits the Word's origin and the Daily Crossword of
 * 0.8.12; format 7 keeps format 6's layout, adding only the table
 * `word_moods`, and admits the Word's moods of 0.8.13; format 8
 * keeps format 7's layout, adding only the Word's illustration column, and
 * admits the Word's Illustration of 0.8.14; format 9 keeps format
 * 8's layout, adding only the source's short name column, and admits the
 * short names of the «Джерело:» line; format 10 drops the table
 * `word_moods` and the Word's moods, which a Mood no longer tags, and adds the
 * Curated Collection tables (`curated_collections` and
 * `curated_collection_entries`) of the Dashboard's rail (spec #1564);
 * format 11 adds the columns `description` and `tone` to both Category tables
 * (spec #1604), and later the Word's `needs_new_recording` column, which no
 * app reads, so the format stays (spec #1708); format 12 adds the media
 * tables `media_recordings` and `media_illustrations` and the metadata key
 * `media_base` (ADR 0099); format 13 adds the Tip's `exceptions_explanation`
 * column and the table `tip_exception_words`, the «Винятки» tab of a Tip;
 * format 14 adds the Curated Collection's `pictogram` column, and later the
 * Word's `short_definition` column, which a build before it never reads, so
 * the format stays; `openPack` refuses a pack of format 14 without the column
 * (ADR 0211); the Word's `replaced_by` column came the same way (ADR 0214),
 * and the `rarity` column of Corrections, Idioms, Synonym Rows and Tips
 * (ADR 0217), and the Word's `aspect` column, and the table
 * `correction_distractors` (ADR 0228), and the table `entry_distractors` of
 * Distractor pools (ADR 0232), and the `out_of_game` column of Words and
 * Idioms (ADR 0232), and the Word's `subcategory_id` column (ADR 0238),
 * which `openPack` requires alike. A build before
 * `out_of_game` neither reads nor writes it: its default keeps a Word or an
 * Idiom that build writes in the games.
 */
export const PACK_FORMAT = 14;

/**
 * Where each field of the pack metadata lies in the `metadata` table, and how
 * its text reads back. The field `contentChecksum` keeps the key `checksum`
 * of packs built before it was renamed, so the layout stays as it was.
 */
const METADATA_FIELDS = {
  editionId: { key: 'edition_id', read: String },
  contentVersion: { key: 'content_version', read: Number },
  contentChecksum: { key: 'checksum', read: String },
  packFormat: { key: 'pack_format', read: Number },
} as const satisfies Record<keyof PackMetadata, { key: string; read: (text: string) => unknown }>;

/** Every field of the pack metadata, once each: the table names each field as its own value. */
const METADATA_KEYS: readonly (keyof PackMetadata)[] = Object.values({
  editionId: 'editionId',
  contentVersion: 'contentVersion',
  contentChecksum: 'contentChecksum',
  packFormat: 'packFormat',
} satisfies { readonly [Field in keyof PackMetadata]: Field });

/** One row of the `metadata` table. */
export interface MetadataRow {
  readonly key: string;
  readonly value: string;
}

/** The rows of the `metadata` table that record the metadata. */
export function metadataRows(metadata: PackMetadata): MetadataRow[] {
  return METADATA_KEYS.flatMap((field) => {
    const value = metadata[field];
    return value === undefined ? [] : [{ key: METADATA_FIELDS[field].key, value: String(value) }];
  });
}

/** The metadata the rows record. Throws when a key is missing or a value is invalid. */
export function metadataOf(rows: readonly MetadataRow[]): PackMetadata {
  const values = new Map(rows.map(({ key, value }) => [key, value]));
  const fields = Object.entries(METADATA_FIELDS).map(([field, { key, read }]) => {
    const text = values.get(key);
    return [field, text === undefined ? undefined : read(text)];
  });
  return PackMetadataSchema.parse(Object.fromEntries(fields));
}

/** Everything that goes into a pack, already validated and sorted. */
export interface PackContent {
  readonly editionId: string;
  readonly contentVersion: number;
  readonly categories: readonly Category[];
  readonly correctionCategories: readonly Category[];
  readonly words: readonly Word[];
  readonly corrections: readonly Correction[];
  readonly idioms: readonly Idiom[];
  readonly synonymRows: readonly SynonymRow[];
  readonly tips: readonly Tip[];
  /**
   * The days of the Daily Crossword, in date order; unset when the Edition
   * keeps none, so the content checksum of an Edition without days stays as
   * it was.
   */
  readonly crosswordDays?: readonly CrosswordDay[];
  /**
   * The Curated Collections in id order; unset when the Edition authors none,
   * so the content checksum of an Edition without them stays as it was.
   */
  readonly curatedCollections?: readonly CuratedCollection[];
  /**
   * The ids of the Words whose text changed since their Recordings, from the
   * backend's snapshot; unset when none, so the content checksum of a pack
   * without them stays as it was.
   */
  readonly needsNewRecording?: readonly string[];
}

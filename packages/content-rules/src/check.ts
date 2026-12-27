import type {
  Correction,
  CrosswordDay,
  CuratedCollection,
  EditionConfig,
  Idiom,
  SynonymRow,
  Tip,
  Word,
} from '@slovo/contracts';
import { labelFieldOf } from '@slovo/contracts';

import {
  checkCrosswordDay,
  checkCrosswordDays,
  retiredInDaysToCome,
  unknownCrosswordEntries,
} from './crossword-days';
import { checkCuratedCollections } from './curated-collections';
import { withDistractorCheckKept } from './distractor-check';
import { checkEntries, checkMixedScript } from './entries';
import { parseRecord, type AuthoredRecord, type RecordKind } from './parse-record';
import { protectedLiteraryUses } from './public-domain';
import type { Authored, Refusal } from './refusal';
import { checkSynonymRows } from './synonym-rows';
import { checkTips } from './tips';

/** Every record of an Edition's content that passed its schema, by kind. */
export interface ContentSet {
  readonly words: readonly Authored<Word>[];
  readonly corrections: readonly Authored<Correction>[];
  readonly idioms: readonly Authored<Idiom>[];
  readonly synonymRows: readonly Authored<SynonymRow>[];
  readonly tips: readonly Authored<Tip>[];
  readonly curatedCollections: readonly Authored<CuratedCollection>[];
  /** The crossword days; absent when the Edition has none. */
  readonly crosswordDays?: readonly CrosswordDay[];
}

/** The records of each kind of an Edition's content, each with its id. */
export interface ContentRecords {
  readonly word: readonly Word[];
  readonly correction: readonly Correction[];
  readonly idiom: readonly Idiom[];
  readonly synonymRow: readonly SynonymRow[];
  readonly tip: readonly Tip[];
  readonly curatedCollection: readonly CuratedCollection[];
  readonly crosswordDay: readonly CrosswordDay[];
}

/** Where a record is located in a refusal: `<kind>/<id>`. */
export const recordFileOf = (kind: RecordKind, id: string): string => `${kind}/${id}`;

/**
 * The content set of the records, each located by `fileOf`, `recordFileOf`
 * by default, as a save is checked against it.
 */
export function contentSetOf(
  records: ContentRecords,
  fileOf: (kind: RecordKind, id: string) => string = recordFileOf,
): ContentSet {
  const authored = <T extends { readonly id: string }>(kind: RecordKind, entries: readonly T[]) =>
    entries.map((entry) => ({ file: fileOf(kind, entry.id), entry }));
  return {
    words: authored('word', records.word),
    corrections: authored('correction', records.correction),
    idioms: authored('idiom', records.idiom),
    synonymRows: authored('synonymRow', records.synonymRow),
    tips: authored('tip', records.tip),
    curatedCollections: authored('curatedCollection', records.curatedCollection),
    crosswordDays: [...records.crosswordDay].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

/**
 * Every content rule over a whole set of records, as a build or an import
 * checks it. `today` is the day the public domain is judged on.
 */
export function checkContentSet(
  config: EditionConfig,
  set: ContentSet,
  { today }: { today: Date },
): Refusal[] {
  return checkSet(config, set, today, () => true);
}

/** The content rules over the set, the rules of one Entry alone on the Entries whose file `checksFile` takes. */
function checkSet(
  config: EditionConfig,
  set: ContentSet,
  today: Date,
  checksFile: (file: string) => boolean,
): Refusal[] {
  const { words, corrections, idioms, synonymRows, tips, curatedCollections } = set;
  return [
    ...checkEntries(config, words, corrections, idioms, checksFile),
    ...checkMixedScript([...words, ...corrections, ...idioms, ...synonymRows, ...tips], checksFile),
    ...checkSynonymRows(config, words, synonymRows, checksFile),
    ...checkTips(config, tips, checksFile),
    ...checkCuratedCollections(config, curatedCollections, [
      ...words,
      ...corrections,
      ...idioms,
      ...synonymRows,
      ...tips,
    ]),
    ...unknownCrosswordEntries(set.crosswordDays ?? [], [...words, ...corrections]),
    ...checkCrosswordDays(set.crosswordDays),
    ...protectedLiteraryUses(corrections, today),
  ];
}

/** One save of a record: its kind, the id it is saved under and the fields it is saved with. */
export interface RecordWrite {
  readonly kind: RecordKind;
  /** The record's id; a Crossword day's is its date. */
  readonly id: string;
  readonly fields: Readonly<Record<string, unknown>>;
}

/**
 * The days a write is judged on: `today` for the public domain, and
 * `editionDate`, today's date in the Edition's time zone, the day a
 * Crossword day is published on and a Curated Collection given no date
 * is published on.
 */
export interface WriteDates {
  readonly today: Date;
  readonly editionDate: string;
}

/** A write as the content rules judge it: refused by its schema, or parsed with what the rules refuse in it. */
export type CheckedWrite =
  | { readonly parsed: false; readonly refusals: readonly Refusal[] }
  | {
      readonly parsed: true;
      readonly record: AuthoredRecord;
      readonly refusals: readonly Refusal[];
    };

/** The most bytes of JSON one record holds: the largest written holds about 10 KB. */
const RECORD_MAX_BYTES = 64 * 1024;
/** The most characters of the text a record is known by, such as a Lemma: the longest written has about 55. */
const LABEL_MAX_LENGTH = 500;

/** Why a write is refused by its size, before its fields are read; none for a record of a usual size. */
function sizeRefusal(
  kind: RecordKind,
  file: string,
  json: Readonly<Record<string, unknown>>,
): Refusal | undefined {
  const bytes = new TextEncoder().encode(JSON.stringify(json)).length;
  if (bytes > RECORD_MAX_BYTES) {
    return {
      rule: 'limit',
      file,
      message: `The record holds ${String(bytes)} bytes: a record holds ${String(RECORD_MAX_BYTES)} or fewer`,
    };
  }
  const field = labelFieldOf(kind);
  const label = json[field];
  // A Synonym Row is known by its dominant, whose text is one of its values.
  const texts = typeof label === 'object' && label !== null ? Object.values(label) : [label];
  return texts.some((text) => typeof text === 'string' && text.length > LABEL_MAX_LENGTH)
    ? {
        rule: 'limit',
        file,
        field,
        message: `Holds more than ${String(LABEL_MAX_LENGTH)} characters`,
      }
    : undefined;
}

/**
 * Every content rule over one write saved into the current set, as the
 * write API saves it and `pnpm content check` checks it: a record too large is
 * refused unread, the fields are parsed under the write's id, then the record takes the place of the one
 * of its id, or joins the set. The refusals of the saved record come back,
 * and those the save newly causes in other records (a retire under a
 * Curated Collection); what the set already broke stays its own.
 */
export function checkWrite(
  config: EditionConfig,
  set: ContentSet,
  { kind, id, fields }: RecordWrite,
  dates: WriteDates,
): CheckedWrite {
  const file = recordFileOf(kind, id);
  const json =
    kind === 'crosswordDay' ? fields : { ...withPublishDate(kind, fields, dates.editionDate), id };
  const oversized = sizeRefusal(kind, file, json);
  if (oversized !== undefined) return { parsed: false, refusals: [oversized] };
  const parsed = parseRecord(kind, file, json);
  if (!parsed.ok) return { parsed: false, refusals: parsed.refusals };
  const record = withDistractorCheckKept(savedOf(set, kind, id), parsed.record);
  return { parsed: true, record, refusals: checkRecord(config, set, record, dates) };
}

/** The saved Word, Idiom or Correction of the id a write replaces, if any. */
function savedOf(set: ContentSet, kind: RecordKind, id: string): AuthoredRecord | undefined {
  const of = <K extends 'word' | 'idiom' | 'correction', E extends { readonly id: string }>(
    entryKind: K,
    entries: readonly Authored<E>[],
  ) => {
    const found = entries.find(({ entry }) => entry.id === id);
    return found === undefined ? undefined : { kind: entryKind, ...found };
  };
  switch (kind) {
    case 'word':
      return of(kind, set.words);
    case 'idiom':
      return of(kind, set.idioms);
    case 'correction':
      return of(kind, set.corrections);
    default:
      return undefined;
  }
}

/**
 * The writes checked one after another, as the write API saves them in
 * turn: each against the set with every write before it that passed,
 * each answered with its write.
 */
export function checkWrites<W extends RecordWrite>(
  config: EditionConfig,
  set: ContentSet,
  writes: readonly W[],
  dates: WriteDates,
): { readonly write: W; readonly checked: CheckedWrite }[] {
  let current = set;
  return writes.map((write) => {
    const checked = checkWrite(config, current, write, dates);
    if (checked.parsed && checked.refusals.length === 0) {
      current = withRecord(current, checked.record);
    }
    return { write, checked };
  });
}

/** The fields with a Curated Collection's publish date: one given none is published on the Edition's day. */
function withPublishDate(
  kind: RecordKind,
  fields: Readonly<Record<string, unknown>>,
  editionDate: string,
): Readonly<Record<string, unknown>> {
  if (kind !== 'curatedCollection') return fields;
  const publishedOn = fields['publishedOn'];
  return publishedOn === undefined || publishedOn === ''
    ? { ...fields, publishedOn: editionDate }
    : fields;
}

function checkRecord(
  config: EditionConfig,
  set: ContentSet,
  record: AuthoredRecord,
  { today, editionDate }: WriteDates,
): Refusal[] {
  if (record.kind === 'crosswordDay') {
    return checkCrosswordDay(
      set.crosswordDays ?? [],
      record.entry,
      [...set.words, ...set.corrections],
      { file: record.file, today: editionDate },
    );
  }
  const near = concernedBy(set, record);
  // The rules of one Entry alone give the other records what they gave before, so only the record's run.
  const before = new Set(checkSet(config, near, today, () => false).map(keyOf));
  const after = checkSet(config, withRecord(near, record), today, (file) => file === record.file);
  return [
    ...after.filter((refusal) => refusal.file === record.file || !before.has(keyOf(refusal))),
    ...writtenCorrectionRarity(record),
    ...writtenDistractorPool(set, record),
    ...retiredInCrosswordDays(set, record, editionDate),
  ];
}

/** The ids of the other records a record names. */
function namedIn(record: Exclude<AuthoredRecord, { kind: 'crosswordDay' }>): readonly string[] {
  switch (record.kind) {
    case 'word': {
      const { correctionIds, replacedBy } = record.entry;
      return replacedBy === undefined ? correctionIds : [...correctionIds, replacedBy];
    }
    case 'synonymRow': {
      const { dominant, members } = record.entry;
      return [dominant, ...members].flatMap(({ wordId }) => (wordId === undefined ? [] : [wordId]));
    }
    case 'curatedCollection':
      return record.entry.entryIds;
    case 'correction':
    case 'idiom':
    case 'tip':
      return [];
  }
}

/**
 * The part of the set a save of the record can be refused over, in the set's
 * order: the records of its id, those it names, the Curated Collections that
 * name it, and those a rule compares it with (the Words of its primary
 * Definition, the Idioms). A save adds or replaces a record and never takes
 * one away, so the rest keeps the refusals it had, the Crossword days too.
 * Checking the whole set for each save made a big Batch too slow to publish.
 *
 * A new rule across records must have the records it compares here.
 */
function concernedBy(
  set: ContentSet,
  record: Exclude<AuthoredRecord, { kind: 'crosswordDay' }>,
): ContentSet {
  const { id } = record.entry;
  const ids = new Set([id, ...namedIn(record)]);
  const named = <T extends { readonly id: string }>(records: readonly Authored<T>[]) =>
    records.filter(({ entry }) => ids.has(entry.id));
  const definition = record.kind === 'word' ? record.entry.primaryDefinition.trim() : undefined;
  return {
    words: set.words.filter(
      ({ entry }) => ids.has(entry.id) || entry.primaryDefinition.trim() === definition,
    ),
    corrections: named(set.corrections),
    idioms: record.kind === 'idiom' ? set.idioms : named(set.idioms),
    synonymRows: named(set.synonymRows),
    tips: named(set.tips),
    curatedCollections: set.curatedCollections.filter(
      ({ entry }) => entry.id === id || entry.entryIds.includes(id),
    ),
  };
}

/**
 * A Retired Word or Correction stands in no Crossword day after the
 * Edition's day: a write that retires one, or edits a Retired one, is
 * refused with the dates of the days to come that hold it, for the editor to
 * give them other words first. The days on or before it are published and
 * keep it, as they were made.
 */
function retiredInCrosswordDays(
  set: ContentSet,
  record: AuthoredRecord,
  editionDate: string,
): Refusal[] {
  if ((record.kind !== 'word' && record.kind !== 'correction') || !record.entry.retired) return [];
  const { id } = record.entry;
  const dates = retiredInDaysToCome(set.crosswordDays ?? [], id, editionDate);
  return dates.length === 0
    ? []
    : [
        {
          rule: 'crossword-day-retired',
          file: record.file,
          entryId: id,
          field: 'retired',
          message: `${id} stands in the Crossword days to come of ${dates.join(', ')}: give those days other words before it is Retired`,
        },
      ];
}

/**
 * A Word's or an Idiom's Distractor pool names live Entries of its kind
 * (ADR 0232). Only a write checks it, and only the ids the write brings: an
 * Entry Retired after the pool was written stays in it, and the Core drops it.
 */
function writtenDistractorPool(set: ContentSet, record: AuthoredRecord): Refusal[] {
  if (record.kind !== 'word' && record.kind !== 'idiom') return [];
  const { entry } = record;
  const kin: readonly { readonly entry: { readonly id: string; readonly retired: boolean } }[] =
    record.kind === 'word' ? set.words : set.idioms;
  const had = new Set(poolOf(set, record.kind, entry.id) ?? []);
  const live = new Set(kin.filter((other) => !other.entry.retired).map((other) => other.entry.id));
  const name = record.kind === 'word' ? 'Word' : 'Idiom';
  return (entry.distractorIds ?? []).flatMap((id, place) =>
    had.has(id) || live.has(id)
      ? []
      : [
          {
            rule: 'distractor-pool' as const,
            file: record.file,
            entryId: entry.id,
            field: `distractorIds.${String(place)}`,
            message: `Not a live ${name} of the Edition: ${JSON.stringify(id)}`,
          },
        ],
  );
}

/** The pool the content set holds for the Entry, before the write. */
function poolOf(
  set: ContentSet,
  kind: 'word' | 'idiom',
  id: string,
): readonly string[] | undefined {
  const entries: readonly {
    readonly entry: { readonly id: string; readonly distractorIds?: readonly string[] | undefined };
  }[] = kind === 'word' ? set.words : set.idioms;
  return entries.find((other) => other.entry.id === id)?.entry.distractorIds;
}

/**
 * A live Correction is written of rarity 2 or more: SLOVO does not teach the
 * mistakes everyone knows (owner, 08.12). Only a write checks it, a new or
 * edited Correction, so the Corrections of rarity 1 already in the content
 * still build until they are retired.
 */
function writtenCorrectionRarity(record: AuthoredRecord): Refusal[] {
  if (record.kind !== 'correction' || record.entry.rarity !== 1 || record.entry.retired) return [];
  return [
    {
      rule: 'correction-rarity',
      file: record.file,
      entryId: record.entry.id,
      field: 'rarity',
      message:
        'Not allowed: a Correction of rarity 1 is one everyone knows; raise its rarity or retire it',
    },
  ];
}

function keyOf({ rule, file, entryId, field }: Refusal): string {
  return JSON.stringify([rule, file, entryId, field]);
}

function withRecord(set: ContentSet, record: AuthoredRecord): ContentSet {
  switch (record.kind) {
    case 'crosswordDay':
      return {
        ...set,
        crosswordDays: [
          ...(set.crosswordDays ?? []).filter(({ date }) => date !== record.entry.date),
          record.entry,
        ].sort((a, b) => a.date.localeCompare(b.date)),
      };
    case 'word':
      return { ...set, words: replaced(set.words, record) };
    case 'correction':
      return { ...set, corrections: replaced(set.corrections, record) };
    case 'idiom':
      return { ...set, idioms: replaced(set.idioms, record) };
    case 'synonymRow':
      return { ...set, synonymRows: replaced(set.synonymRows, record) };
    case 'tip':
      return { ...set, tips: replaced(set.tips, record) };
    case 'curatedCollection':
      return { ...set, curatedCollections: replaced(set.curatedCollections, record) };
  }
}

/** The records with the one of the record's id replaced by it, or the record added. */
function replaced<T extends { readonly id: string }>(
  records: readonly Authored<T>[],
  { file, entry }: Authored<T>,
): Authored<T>[] {
  return [...records.filter((other) => other.entry.id !== entry.id), { file, entry }];
}

import type { Correction } from './correction';
import type { CrosswordDay } from './crossword';
import type { CuratedCollection } from './curated-collection';
import type { EntryKind } from './entry';
import type { Idiom } from './idiom';
import type { SynonymRow } from './synonym-row';
import type { Tip } from './tip';
import type { Word } from './word';
import { ID_PREFIX } from './shared';

/**
 * What a kind of content record is (ADR 0090: seven kinds, one table each),
 * declared once for the backend, the content tools and the admin (ADR 0088):
 * its key in the Content snapshot, how its id is made, whether it is an Entry,
 * and the fields it is listed and lined by. An eighth kind is one edit here,
 * and the compiler then names every walk over the kinds that misses it.
 */

/** The kinds of content record, one table each (ADR 0090). */
export const CONTENT_RECORD_KINDS = [
  'word',
  'correction',
  'idiom',
  'synonymRow',
  'tip',
  'curatedCollection',
  'crosswordDay',
] as const;
export type ContentRecordKind = (typeof CONTENT_RECORD_KINDS)[number];

/** How a record's id is made: a prefix of its kind (ADR 0010), or its date. */
export type RecordIdRule =
  { readonly by: 'prefix'; readonly prefix: string } | { readonly by: 'date' };

interface RecordKindTraits {
  /** The key of its list in the Content snapshot and a Patch. */
  readonly snapshotKey: string;
  readonly id: RecordIdRule;
  /** Whether it is an Entry: what the reader discovers, keeps, and a Mistake Report names. */
  readonly entry: boolean;
  /** The field it is listed and searched by in the admin. */
  readonly labelField: string;
  /** The field that says in a line what it is, if any. */
  readonly lineField: string | undefined;
}

const prefixed = (kind: keyof typeof ID_PREFIX) =>
  ({ by: 'prefix', prefix: ID_PREFIX[kind] }) as const;

/** Every kind of content record with what it is. */
export const RECORD_KIND = {
  word: {
    snapshotKey: 'words',
    id: prefixed('word'),
    entry: true,
    labelField: 'lemma',
    lineField: 'primaryDefinition',
  },
  correction: {
    snapshotKey: 'corrections',
    id: prefixed('correction'),
    entry: true,
    labelField: 'nonStandardForm',
    lineField: 'explanation',
  },
  idiom: {
    snapshotKey: 'idioms',
    id: prefixed('idiom'),
    entry: true,
    labelField: 'expression',
    lineField: 'primaryDefinition',
  },
  synonymRow: {
    snapshotKey: 'synonymRows',
    id: prefixed('synonymRow'),
    entry: true,
    labelField: 'dominant',
    lineField: 'meaning',
  },
  tip: {
    snapshotKey: 'tips',
    id: prefixed('tip'),
    entry: true,
    labelField: 'title',
    lineField: 'explanation',
  },
  curatedCollection: {
    snapshotKey: 'curatedCollections',
    id: prefixed('curatedCollection'),
    entry: false,
    labelField: 'name',
    lineField: 'description',
  },
  crosswordDay: {
    snapshotKey: 'crosswordDays',
    id: { by: 'date' },
    entry: false,
    labelField: 'date',
    lineField: undefined,
  },
} as const satisfies Readonly<Record<ContentRecordKind, RecordKindTraits>>;

/** The record of each kind, as its contract's schema gives it. */
export interface ContentRecordOf {
  readonly word: Word;
  readonly correction: Correction;
  readonly idiom: Idiom;
  readonly synonymRow: SynonymRow;
  readonly tip: Tip;
  readonly curatedCollection: CuratedCollection;
  readonly crosswordDay: CrosswordDay;
}

/** The kinds of record that are Entries, in the order of every kind. */
export const ENTRY_KINDS = [
  'word',
  'correction',
  'idiom',
  'synonymRow',
  'tip',
] as const satisfies readonly EntryKind[];

/** Whether a kind of record is an Entry. */
export const isEntryKind = (kind: ContentRecordKind): kind is EntryKind => RECORD_KIND[kind].entry;

/** The kinds of record whose id is made with a prefix: every kind but the Crossword day. */
export type PrefixedRecordKind = {
  [K in ContentRecordKind]: (typeof RECORD_KIND)[K]['id'] extends { by: 'prefix' } ? K : never;
}[ContentRecordKind];

/** The kinds of record whose id is made with a prefix, in the order of every kind. */
export const PREFIXED_RECORD_KINDS: readonly PrefixedRecordKind[] = CONTENT_RECORD_KINDS.filter(
  (kind): kind is PrefixedRecordKind => RECORD_KIND[kind].id.by === 'prefix',
);

/** The key of a kind's list in the Content snapshot. */
export type SnapshotKeyOf<K extends ContentRecordKind> = (typeof RECORD_KIND)[K]['snapshotKey'];
export type SnapshotKey = SnapshotKeyOf<ContentRecordKind>;

export const snapshotKeyOf = <K extends ContentRecordKind>(kind: K): SnapshotKeyOf<K> =>
  RECORD_KIND[kind].snapshotKey;

/** The field a record of the kind is listed and searched by. */
export const labelFieldOf = (kind: ContentRecordKind): string => RECORD_KIND[kind].labelField;

/** The field of a record of the kind that says in a line what it is; none for a Crossword day. */
export const lineFieldOf = (kind: ContentRecordKind): string | undefined =>
  RECORD_KIND[kind].lineField;

/** One value for every kind of record. */
export function eachRecordKind<T>(
  valueOf: (kind: ContentRecordKind) => T,
): Readonly<Record<ContentRecordKind, T>> {
  return {
    word: valueOf('word'),
    correction: valueOf('correction'),
    idiom: valueOf('idiom'),
    synonymRow: valueOf('synonymRow'),
    tip: valueOf('tip'),
    curatedCollection: valueOf('curatedCollection'),
    crosswordDay: valueOf('crosswordDay'),
  };
}

/** The lists of a snapshot (or anything keyed like one), by kind. */
export function byRecordKind<S extends Readonly<Record<SnapshotKey, unknown>>>(
  snapshot: S,
): { readonly [K in ContentRecordKind]: S[SnapshotKeyOf<K>] } {
  return {
    word: snapshot.words,
    correction: snapshot.corrections,
    idiom: snapshot.idioms,
    synonymRow: snapshot.synonymRows,
    tip: snapshot.tips,
    curatedCollection: snapshot.curatedCollections,
    crosswordDay: snapshot.crosswordDays,
  };
}

/** Values by kind, keyed as the snapshot keys its lists. */
export function bySnapshotKey<T extends Readonly<Record<ContentRecordKind, unknown>>>(
  byKind: T,
): { readonly [K in ContentRecordKind as SnapshotKeyOf<K>]: T[K] } {
  return {
    words: byKind.word,
    corrections: byKind.correction,
    idioms: byKind.idiom,
    synonymRows: byKind.synonymRow,
    tips: byKind.tip,
    curatedCollections: byKind.curatedCollection,
    crosswordDays: byKind.crosswordDay,
  };
}

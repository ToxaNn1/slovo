import type { RecordKind, Refusal } from '@slovo/content-rules';

/** The words of one content write (ADR 0090), shared by the record write path and the Batch. */

/** What a write published, or held as a Draft (ADR 0220). */
export interface Written {
  readonly status: 'published' | 'held';
  readonly id: string;
  readonly recordVersion: number;
  readonly contentVersion: number;
  readonly batchId: string;
  readonly needsNewRecording?: boolean;
}

/** Why a write or a read of the content queue was not done. */
export type WriteRefusal =
  | { readonly ok: false; readonly reason: 'not-found' | 'not-imported' }
  | { readonly ok: false; readonly reason: 'refused'; readonly refusals: readonly Refusal[] }
  | { readonly ok: false; readonly reason: 'stale'; readonly currentVersion: number };

export type WriteResult = { readonly ok: true; readonly written: Written } | WriteRefusal;

/** Who a write comes from: an Агент by its token, or an Admin user of a session in the content editor. */
export type Writer =
  | { readonly kind: 'agent'; readonly name: string }
  | { readonly kind: 'admin-user'; readonly email: string };

/** The field a record of each kind is listed by in the content editor. */
const LABEL_FIELD: Readonly<Record<RecordKind, string>> = {
  word: 'lemma',
  correction: 'nonStandardForm',
  idiom: 'expression',
  synonymRow: 'dominant',
  tip: 'title',
  curatedCollection: 'name',
  crosswordDay: 'date',
};

/** The text a record is listed and searched by. */
export function labelOf(kind: RecordKind, fields: Readonly<Record<string, unknown>>): string {
  const value = fields[LABEL_FIELD[kind]];
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null) {
    const text = Object.values(value).find((part) => typeof part === 'string');
    if (typeof text === 'string') return text;
  }
  return typeof fields['id'] === 'string' ? fields['id'] : '';
}

/** The field of a record of each kind that says in a line what it is. */
const LINE_FIELD: Readonly<Record<RecordKind, string | undefined>> = {
  word: 'primaryDefinition',
  correction: 'explanation',
  idiom: 'primaryDefinition',
  synonymRow: 'meaning',
  tip: 'explanation',
  curatedCollection: 'description',
  crosswordDay: undefined,
};

/** The longest line the Content queue shows of a record. */
const LINE_LENGTH = 140;

/** A short line of the record: its Definition, meaning, Correction or the like; empty when its kind has none. */
export function lineOf(kind: RecordKind, fields: Readonly<Record<string, unknown>>): string {
  const field = LINE_FIELD[kind];
  const value = field === undefined ? undefined : fields[field];
  if (typeof value !== 'string') return '';
  return value.length > LINE_LENGTH ? `${value.slice(0, LINE_LENGTH - 1)}…` : value;
}

/** One write of a record: what it changes, from which record version, in which batch. */
export type ContentWrite =
  | { readonly op: 'create'; readonly fields: Readonly<Record<string, unknown>> }
  | {
      readonly op: 'edit';
      readonly id: string;
      readonly recordVersion: number;
      readonly fields: Readonly<Record<string, unknown>>;
    }
  | {
      readonly op: 'retire';
      readonly id: string;
      readonly recordVersion: number;
      /** The Word that replaces the Retired Word (ADR 0214). */
      readonly replacedBy?: string | undefined;
    };

/** A record as a row keeps it: the fields with what each save keeps beside them. */
export interface StoredRecord {
  readonly id: string;
  readonly fields: object;
  readonly recordVersion: number;
}

/** A stale write's refusal, with the record's current version. */
export const staleAt = (currentVersion: number): WriteRefusal => ({
  ok: false,
  reason: 'stale',
  currentVersion,
});

/** A refusal met inside a write's transaction, thrown so that the transaction rolls back. */
export class Refused extends Error {
  constructor(readonly refusal: WriteRefusal) {
    super(refusal.reason);
  }
}

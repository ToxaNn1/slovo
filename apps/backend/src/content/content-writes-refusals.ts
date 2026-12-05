import { recordFileOf, type RecordKind, type Refusal } from '@slovo/content-rules';

import type { ContentWrite, StoredRecord } from './content-write';

/**
 * Why a write of a Crossword day is refused by its date, the day's id: an
 * edit keeps the date, and an added day takes a date no day has.
 */
export function datedRefusal(
  kind: RecordKind,
  change: ContentWrite,
  days: readonly { readonly id: string }[],
): Refusal | undefined {
  if (kind !== 'crosswordDay' || change.op === 'retire') return undefined;
  const date = change.fields['date'];
  const file = recordFileOf(kind, change.op === 'edit' ? change.id : String(date));
  if (change.op === 'edit' && date !== change.id) {
    return {
      rule: 'crossword-day-date',
      file,
      field: 'date',
      message: `A day keeps its date: ${change.id}`,
    };
  }
  if (change.op === 'create' && days.some(({ id }) => id === date)) {
    return {
      rule: 'duplicate-id',
      file,
      field: 'date',
      message: `The day of ${String(date)} is already written: edit it instead`,
    };
  }
  return undefined;
}

/**
 * Why a write is refused by the Word it names as replacing a Retired Word
 * (ADR 0214): a link, new or changed, names a live Word of the Edition that
 * is not the Word itself. A link the record already has stays as it is, for
 * the replacing Word may be Retired later.
 */
export function replacedByRefusal(
  kind: RecordKind,
  id: string,
  change: ContentWrite,
  current: StoredRecord | undefined,
  words: readonly { readonly id: string; readonly fields: { readonly retired?: boolean } }[],
): Refusal | undefined {
  const replacedBy = change.op === 'retire' ? change.replacedBy : change.fields['replacedBy'];
  if (replacedBy === undefined) return undefined;
  const refusal = (message: string): Refusal => ({
    rule: 'replaced-by',
    file: recordFileOf(kind, id),
    field: 'replacedBy',
    message,
  });
  if (kind !== 'word') {
    // Of an edit or a create the kind's own schema speaks.
    return change.op === 'retire'
      ? refusal('Only a Word names the Word that replaces it')
      : undefined;
  }
  const had =
    current !== undefined && 'replacedBy' in current.fields ? current.fields.replacedBy : undefined;
  if (replacedBy === had) return undefined;
  if (replacedBy === id) return refusal('A Word is not replaced by itself');
  return words.some((word) => word.id === replacedBy && !word.fields.retired)
    ? undefined
    : refusal(`Not a live Word of the Edition: ${JSON.stringify(replacedBy)}`);
}

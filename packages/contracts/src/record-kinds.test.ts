import { describe, expect, it } from 'vitest';

import { ContentSnapshotSchema } from './api/content';
import { EntrySchema } from './entry';
import {
  bySnapshotKey,
  CONTENT_RECORD_KINDS,
  ENTRY_KINDS,
  eachRecordKind,
  isEntryKind,
  labelFieldOf,
  lineFieldOf,
  PREFIXED_RECORD_KINDS,
  byRecordKind,
  RECORD_KIND,
  snapshotKeyOf,
} from './record-kinds';

describe('the record kinds', () => {
  it('name every list of records the Content snapshot holds, by its key', () => {
    const keys = CONTENT_RECORD_KINDS.map(snapshotKeyOf);
    expect(new Set(keys).size).toBe(CONTENT_RECORD_KINDS.length);
    expect(Object.keys(ContentSnapshotSchema.shape)).toEqual(expect.arrayContaining(keys));
  });

  it('count as Entries exactly the kinds an Entry can be', () => {
    const entryKinds = EntrySchema.options.map((option) => option.shape.kind.parse(undefined));
    expect([...ENTRY_KINDS].sort()).toEqual(entryKinds.sort());
    expect(CONTENT_RECORD_KINDS.filter(isEntryKind)).toEqual(ENTRY_KINDS);
  });

  it('give an id prefix to every kind but the dated Crossword day', () => {
    expect(RECORD_KIND.word.id).toEqual({ by: 'prefix', prefix: 'w_' });
    expect(RECORD_KIND.curatedCollection.id).toEqual({ by: 'prefix', prefix: 'cc_' });
    expect(RECORD_KIND.crosswordDay.id).toEqual({ by: 'date' });
    expect(PREFIXED_RECORD_KINDS).toEqual(
      CONTENT_RECORD_KINDS.filter((kind) => kind !== 'crosswordDay'),
    );
  });

  it('list and line a record by its kind’s fields', () => {
    expect(labelFieldOf('word')).toBe('lemma');
    expect(labelFieldOf('crosswordDay')).toBe('date');
    expect(lineFieldOf('synonymRow')).toBe('meaning');
    expect(lineFieldOf('crosswordDay')).toBeUndefined();
  });
});

describe('walking records by kind', () => {
  it('builds one value for every kind', () => {
    expect(eachRecordKind((kind) => kind.length)).toEqual({
      word: 4,
      correction: 10,
      idiom: 5,
      synonymRow: 10,
      tip: 3,
      curatedCollection: 17,
      crosswordDay: 12,
    });
  });

  it('reads the lists of a snapshot by kind and back again', () => {
    const snapshot = {
      words: ['w'],
      corrections: ['c'],
      idioms: ['i'],
      synonymRows: ['r'],
      tips: ['t'],
      curatedCollections: ['cc'],
      crosswordDays: ['d'],
      editionId: 'uk',
    };
    const byKind = byRecordKind(snapshot);
    expect(byKind).toEqual({
      word: ['w'],
      correction: ['c'],
      idiom: ['i'],
      synonymRow: ['r'],
      tip: ['t'],
      curatedCollection: ['cc'],
      crosswordDay: ['d'],
    });
    const { editionId: _, ...lists } = snapshot;
    expect(bySnapshotKey(byKind)).toEqual(lists);
  });
});

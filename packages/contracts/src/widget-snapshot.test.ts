import { describe, expect, it } from 'vitest';

import { issuesOf, repoJson } from './test-support';
import {
  parseWidgetWishes,
  serializeWidgetSnapshot,
  WidgetSnapshotSchema,
} from './widget-snapshot';

/** The example the Ukrainian Edition ships for the widget, the valid shape the cases change. */
const snapshot = WidgetSnapshotSchema.parse(repoJson('editions/uk/widget-snapshot.example.json'));

const [word = snapshot.entries[0]] = snapshot.entries;

describe('the Widget Snapshot', () => {
  it('reads the example snapshot of the Edition', () => {
    expect(snapshot.entries.length).toBeGreaterThan(1);
    expect(issuesOf(WidgetSnapshotSchema, { ...snapshot, collections: [], favorites: [] })).toEqual(
      [],
    );
  });

  it('refuses an Entry twice among the entries', () => {
    expect(
      issuesOf(WidgetSnapshotSchema, { ...snapshot, entries: [...snapshot.entries, word] }),
    ).toEqual(['entries: Expected each Entry once']);
  });

  it('refuses an id twice in a list of a mode', () => {
    expect(
      issuesOf(WidgetSnapshotSchema, { ...snapshot, favorites: [word?.id, word?.id] }),
    ).toEqual(['favorites: Expected each Entry id at most once']);
  });

  it('refuses an id of a mode that is none of the entries, where it stands', () => {
    const [collection] = snapshot.collections;

    expect(
      issuesOf(WidgetSnapshotSchema, {
        ...snapshot,
        allEntries: [...snapshot.allEntries, 'w_gone'],
        favorites: ['w_lost'],
        collections: [collection, { id: 'k_other', name: 'Інша', entryIds: [word?.id, 'c_away'] }],
      }),
    ).toEqual([
      `allEntries.${String(snapshot.allEntries.length)}: Expected w_gone among the entries`,
      'favorites.0: Expected w_lost among the entries',
      'collections.1.entryIds.1: Expected c_away among the entries',
    ]);
  });

  it('writes a snapshot as it reads, and refuses to write a broken one', () => {
    expect(WidgetSnapshotSchema.parse(JSON.parse(serializeWidgetSnapshot(snapshot)))).toEqual(
      snapshot,
    );
    expect(() => serializeWidgetSnapshot({ ...snapshot, favorites: ['w_lost'] })).toThrow();
  });
});

describe('the widget package in the Widget Snapshot', () => {
  const { buttons, categories, quiz, pinned, ...today } = snapshot;

  it('reads the buttons, the Word Categories, the Widget Quiz and the Pinned Word of the example', () => {
    expect(buttons).toBe(true);
    expect(categories?.length).toBeGreaterThan(0);
    expect(quiz?.[0]?.options).toHaveLength(4);
    expect(pinned?.entryId).toBeDefined();
  });

  it('still reads a snapshot without them, as the widget wrote it before', () => {
    expect(WidgetSnapshotSchema.parse(today)).toEqual(today);
  });

  it('refuses an id of a Word Category, a question or the Pinned Word that is none of the entries', () => {
    const [question] = quiz ?? [];

    expect(
      issuesOf(WidgetSnapshotSchema, {
        ...snapshot,
        categories: [{ id: 'misc', name: 'Різне', entryIds: [word?.id, 'w_gone'] }],
        quiz: [question, { ...question, entryId: 'w_lost' }],
        pinned: { entryId: 'w_away', until: snapshot.writtenAt },
      }),
    ).toEqual([
      'categories.0.entryIds.1: Expected w_gone among the entries',
      'quiz.1.entryId: Expected w_lost among the entries',
      'pinned.entryId: Expected w_away among the entries',
    ]);
  });

  it('takes a question with 4 distinct options and its answer among them', () => {
    const [question] = quiz ?? [];
    const [first = '', second = '', third = ''] = question?.options ?? [];
    const asked = (change: object) =>
      issuesOf(WidgetSnapshotSchema, { ...snapshot, quiz: [{ ...question, ...change }] });

    expect(asked({ options: [first, second, third, first] })).toEqual([
      'quiz.0.options: Expected 4 distinct options',
    ]);
    expect(asked({ options: [first, second, third] })).toHaveLength(1);
    expect(asked({ answer: 4 })).toHaveLength(1);
    expect(asked({ answer: -1 })).toHaveLength(1);
    expect(asked({ voiceOver: ['а', 'б', 'в'] })).toHaveLength(1);
    expect(asked({ answer: 3 })).toEqual([]);
  });
});

describe('the widget wishes', () => {
  const wish = { entryId: 'w_0l24ku', favorite: true, at: '2026-10-16T06:04:00.000Z' };

  it('reads each wish the widget appended, in order', () => {
    const unwish = { ...wish, favorite: false, at: '2026-10-16T06:05:00.000Z' };

    expect(parseWidgetWishes(JSON.stringify([wish, unwish]))).toEqual([wish, unwish]);
  });

  it('drops a broken wish and keeps the rest', () => {
    expect(
      parseWidgetWishes(
        JSON.stringify([
          wish,
          { ...wish, favorite: 'yes' },
          { entryId: '' },
          null,
          'w_1',
          { ...wish, at: 'today' },
        ]),
      ),
    ).toEqual([wish]);
  });

  it('reads no wishes, never throwing, from no file, a broken file or one that is no list', () => {
    expect(parseWidgetWishes(undefined)).toEqual([]);
    expect(parseWidgetWishes('')).toEqual([]);
    expect(parseWidgetWishes('[{"entryId":')).toEqual([]);
    expect(parseWidgetWishes(JSON.stringify(wish))).toEqual([]);
  });
});

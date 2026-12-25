import { describe, expect, it } from 'vitest';

import { issuesOf, repoJson } from './test-support';
import { serializeWidgetSnapshot, WidgetSnapshotSchema } from './widget-snapshot';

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

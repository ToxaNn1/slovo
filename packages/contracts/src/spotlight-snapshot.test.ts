import { describe, expect, it } from 'vitest';

import { SpotlightSnapshotSchema } from './spotlight-snapshot';
import { issuesOf } from './test-support';

const entry = (id: string) => ({
  entry: { kind: 'word', id, headline: 'за́грава', secondLine: 'Відблиск', voiceOver: 'заграва' },
  route: `entry/${id}`,
});

const collection = (id: string) => ({
  id,
  name: 'Для листів',
  secondLine: '2 записи',
  route: `saved/collections/${id}`,
});

const snapshot = {
  entries: [entry('w_1'), entry('w_2')],
  collections: [collection('k_1'), collection('k_2')],
};

describe('the Spotlight snapshot', () => {
  it('reads Entries and Collections, each by its own route', () => {
    expect(issuesOf(SpotlightSnapshotSchema, snapshot)).toEqual([]);
  });

  it('refuses an Entry or a Collection on a route of another', () => {
    expect(
      issuesOf(SpotlightSnapshotSchema, {
        ...snapshot,
        entries: [{ ...entry('w_1'), route: 'entry/w_2' }],
      }),
    ).toEqual(['entries.0: Expected the route of the Entry']);
    expect(
      issuesOf(SpotlightSnapshotSchema, {
        ...snapshot,
        collections: [{ ...collection('k_1'), route: 'saved/collections/k_2' }],
      }),
    ).toEqual(['collections.0: Expected the route of the Collection']);
  });

  it('refuses an Entry or a Collection twice', () => {
    expect(
      issuesOf(SpotlightSnapshotSchema, { ...snapshot, entries: [entry('w_1'), entry('w_1')] }),
    ).toEqual([': Expected each Entry once']);
    expect(
      issuesOf(SpotlightSnapshotSchema, {
        ...snapshot,
        collections: [collection('k_1'), collection('k_1')],
      }),
    ).toEqual([': Expected each Collection once']);
  });
});

import { randomInt } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { signedInAdmin, testApp, testEditions } from '../test-support';

/** An Edition id no other test of the file uses, since they share a database. */
const newEditionId = () => `sn${randomInt(2 ** 40).toString(36)}`;
const PERIOD = { from: '2026-11-01', to: '2026-11-07' };

/** A backend serving two Editions of their own, and an Адмін signed in to it. */
async function analyticsBackend() {
  const ids = [newEditionId(), newEditionId()] as const;
  const app = testApp({ editions: testEditions(ids).read() });
  // The admin is on once a Власник exists; an Адмін reads the Аналітика.
  await signedInAdmin(app, 'owner');
  const { client } = await signedInAdmin(app, 'admin');
  return { app, client, ids };
}

/** The query kinds of the weekly snapshot cards, one per card. */
const SNAPSHOT_KINDS = [
  'snapshotStreak',
  'snapshotLevel',
  'snapshotFavorites',
  'snapshotCollections',
  'snapshotKnown',
] as const;

// Ticket #2490: the weekly snapshot of a reader, by fixed bands, on «Звички й поступ».
describe('The weekly snapshots of «Звички й поступ»', () => {
  it('answers the readers of each fixed band of the Streak, every band the lowest first', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('snapshotStreak', [
      { key: '0', count: 4 },
      { key: '2', count: 3 },
      { key: '1', count: 1 },
      { key: '45', count: 2 },
      { key: '30', count: 5 },
      { key: '365', count: 1 },
    ]);

    const snapshots = await client.admin.analyticsSnapshots({ editionId: ids[0], ...PERIOD });

    expect(snapshots.streak).toEqual([
      { key: '0', count: 4 },
      { key: '1', count: 4 },
      { key: '3', count: 0 },
      { key: '7', count: 0 },
      { key: '14', count: 0 },
      { key: '30', count: 7 },
      { key: '100', count: 1 },
    ]);
    expect(snapshots.fetchedAt).toBe(new Date().toISOString());
  });

  it('answers the Level, Favorites, Collections and Known bands', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('snapshotLevel', [
      { key: '1', count: 6 },
      { key: '4', count: 2 },
      { key: '25', count: 1 },
    ]);
    app.posthog.answer('snapshotFavorites', [{ key: '12', count: 3 }]);
    app.posthog.answer('snapshotCollections', [
      { key: '0', count: 7 },
      { key: '3', count: 2 },
    ]);
    app.posthog.answer('snapshotKnown', [{ key: '500', count: 1 }]);

    const snapshots = await client.admin.analyticsSnapshots({ editionId: ids[0], ...PERIOD });

    expect(snapshots.level).toEqual([
      { key: '0', count: 0 },
      { key: '1', count: 6 },
      { key: '3', count: 2 },
      { key: '5', count: 0 },
      { key: '10', count: 0 },
      { key: '20', count: 1 },
    ]);
    expect(snapshots.favorites).toEqual([
      { key: '0', count: 0 },
      { key: '1', count: 0 },
      { key: '10', count: 3 },
      { key: '50', count: 0 },
      { key: '100', count: 0 },
    ]);
    expect(snapshots.collections).toEqual([
      { key: '0', count: 7 },
      { key: '1', count: 0 },
      { key: '2', count: 2 },
      { key: '5', count: 0 },
      { key: '10', count: 0 },
    ]);
    expect(snapshots.known.at(-1)).toEqual({ key: '500', count: 1 });
  });

  it('answers no rows, never a 0, for a number no snapshot came with', async () => {
    const { client, ids } = await analyticsBackend();

    const snapshots = await client.admin.analyticsSnapshots({ editionId: ids[0], ...PERIOD });

    expect(snapshots).toEqual({
      streak: [],
      level: [],
      favorites: [],
      collections: [],
      known: [],
      fetchedAt: new Date().toISOString(),
    });
  });

  it('asks PostHog one query per card, over the Edition and the period', async () => {
    const { app, client, ids } = await analyticsBackend();

    await client.admin.analyticsSnapshots({ editionId: ids[1], ...PERIOD });

    expect(app.posthog.asked.map(({ kind }) => kind).sort()).toEqual([...SNAPSHOT_KINDS].sort());
    expect(app.posthog.asked).toContainEqual({
      kind: 'snapshotKnown',
      editionIds: [ids[1]],
      period: PERIOD,
      readers: 'all',
    });
  });

  it('answers «PostHog недоступний» while PostHog can not answer', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.down(true);
    await expect(
      client.admin.analyticsSnapshots({ editionId: ids[0], ...PERIOD }),
    ).rejects.toMatchObject({ code: 'ANALYTICS_UNAVAILABLE', status: 503 });
  });

  it('answers 404 for an Edition the backend does not serve', async () => {
    const { client } = await analyticsBackend();
    await expect(
      client.admin.analyticsSnapshots({ editionId: 'nowhere', ...PERIOD }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

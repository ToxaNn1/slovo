import { randomUUID } from 'node:crypto';

import type { Platform } from '@slovo/contracts';
import { ANONYMOUS_READERS_PAGE_SIZE, supportCodeOf } from '@slovo/contracts/admin-api';
import { anonymousReaderKey } from '@slovo/server-core';
import { describe, expect, it } from 'vitest';

import { adminHeaders, signedInAdmin, testApp } from '../test-support';

/** A backend whose admin is on, with a signed-in Власник. */
async function ownerOn() {
  const backend = testApp();
  const owner = await signedInAdmin(backend, 'owner');
  return { ...backend, owner };
}

/** A reader as PostHog answers them: an Install id, first and last seen, the Відвідини, events and platform. */
function readerRow(
  lastSeen: string,
  {
    editionIds = ['uk'],
    visits = 1,
    events = 1,
    firstSeen = '2026-11-01T08:00:00.000Z',
    platform = 'ios',
  }: {
    editionIds?: string[];
    visits?: number;
    events?: number;
    firstSeen?: string;
    platform?: Platform | null;
  } = {},
) {
  const installId = randomUUID();
  const reader = {
    installId,
    supportCode: supportCodeOf(installId),
    editionIds,
    firstSeenAt: firstSeen,
    lastSeenAt: lastSeen,
    visits,
    events,
    platform,
  };
  const row = {
    key: anonymousReaderKey({
      installId,
      editionIds,
      firstSeenAt: new Date(firstSeen),
      lastSeenAt: new Date(lastSeen),
      visits,
      platform,
    }),
    count: events,
  };
  return { reader, row };
}

describe('the anonymous readers in Безпека', () => {
  it('lists each reader PostHog keeps, newest last seen first, with its Editions, Відвідини and events', async () => {
    const backend = await ownerOn();
    const older = readerRow('2026-12-01T10:00:00.000Z', { visits: 3, events: 41 });
    const newer = readerRow('2026-12-04T21:15:30.000Z', {
      editionIds: ['pl', 'uk'],
      firstSeen: '2026-11-20T07:05:00.000Z',
      visits: 12,
      events: 310,
    });
    backend.posthog.answer('anonymousReaders', [older.row, newer.row]);

    const listed = await backend.owner.client.admin.anonymousReaders({});

    expect(listed).toEqual({
      readers: [newer.reader, older.reader],
      total: 2,
      fetchedAt: new Date().toISOString(),
    });
  });

  it('lists an Android Install as one reader, with its platform, beside an iPhone and one that said none', async () => {
    const backend = await ownerOn();
    const android = readerRow('2026-12-04T10:00:00.000Z', { platform: 'android', events: 9 });
    const iPhone = readerRow('2026-12-03T10:00:00.000Z', { platform: 'ios' });
    const unsaid = readerRow('2026-12-02T10:00:00.000Z', { platform: null });
    backend.posthog.answer('anonymousReaders', [unsaid.row, iPhone.row, android.row]);

    const listed = await backend.owner.client.admin.anonymousReaders({});

    expect(listed.readers).toEqual([android.reader, iPhone.reader, unsaid.reader]);
    expect(listed.readers.map(({ platform }) => platform)).toEqual(['android', 'ios', null]);
    expect(listed.total).toBe(3);
  });

  it('lists a page at a time, with the count of all on each, and none past the last', async () => {
    const backend = await ownerOn();
    const rows = Array.from({ length: ANONYMOUS_READERS_PAGE_SIZE + 2 }, (_, index) =>
      readerRow(new Date(Date.UTC(2026, 11, 4, 0, index)).toISOString()),
    );
    backend.posthog.answer(
      'anonymousReaders',
      rows.map(({ row }) => row),
    );
    const newestFirst = rows.map(({ reader }) => reader).reverse();

    const first = await backend.owner.client.admin.anonymousReaders({});
    const second = await backend.owner.client.admin.anonymousReaders({ page: 2 });
    const past = await backend.owner.client.admin.anonymousReaders({ page: 3 });

    expect(first.readers).toEqual(newestFirst.slice(0, ANONYMOUS_READERS_PAGE_SIZE));
    expect(second.readers).toEqual(newestFirst.slice(ANONYMOUS_READERS_PAGE_SIZE));
    expect(past.readers).toEqual([]);
    expect([first.total, second.total, past.total]).toEqual([52, 52, 52]);
  });

  it('finds the one reader of a Support code, as typed in any case, with spaces or without the dash', async () => {
    const backend = await ownerOn();
    const wanted = readerRow('2026-12-01T10:00:00.000Z');
    const other = readerRow('2026-12-04T10:00:00.000Z');
    backend.posthog.answer('anonymousReaders', [wanted.row, other.row]);
    const typed = ` ${wanted.reader.supportCode.toLowerCase().replace('-', ' ')} `;

    const found = await backend.owner.client.admin.anonymousReaders({ supportCode: typed });

    expect(found).toMatchObject({ readers: [wanted.reader], total: 1 });
  });

  it('finds no reader for a Support code no reader has, nor for text that is no code', async () => {
    const backend = await ownerOn();
    const known = readerRow('2026-12-01T10:00:00.000Z');
    backend.posthog.answer('anonymousReaders', [known.row]);
    const unknown = supportCodeOf(randomUUID());

    const none = await backend.owner.client.admin.anonymousReaders({ supportCode: unknown });
    const notACode = await backend.owner.client.admin.anonymousReaders({ supportCode: 'hello' });

    expect(none).toMatchObject({ readers: [], total: 0 });
    expect(notACode).toMatchObject({ readers: [], total: 0 });
  });

  it('lists no reader while none shares statistics', async () => {
    const backend = await ownerOn();

    const listed = await backend.owner.client.admin.anonymousReaders({});

    expect(listed).toMatchObject({ readers: [], total: 0 });
  });

  it('refuses as PostHog down while PostHog cannot answer', async () => {
    const backend = await ownerOn();
    backend.posthog.answer('anonymousReaders', [readerRow('2026-12-04T10:00:00.000Z').row]);
    backend.posthog.down(true);

    await expect(backend.owner.client.admin.anonymousReaders({})).rejects.toMatchObject({
      code: 'ANALYTICS_UNAVAILABLE',
      status: 503,
    });
  });

  it('writes nothing to the Action log for opening the list', async () => {
    const backend = await ownerOn();
    backend.posthog.answer('anonymousReaders', [readerRow('2026-12-04T10:00:00.000Z').row]);
    const before = (await backend.owner.client.admin.actions({})).actions;

    await backend.owner.client.admin.anonymousReaders({});

    expect((await backend.owner.client.admin.actions({})).actions).toEqual(before);
  });

  it('refuses an Адмін and an Агент', async () => {
    const backend = await ownerOn();
    const adminUser = await signedInAdmin(backend, 'admin');
    const { token } = await backend.owner.client.admin.issueAgentToken({
      name: `agent-${randomUUID().slice(0, 8)}`,
      reason: 'content',
    });
    const agent = backend.clientWith({ ...adminHeaders(), authorization: `Bearer ${token}` });

    for (const caller of [adminUser.client, agent]) {
      await expect(caller.admin.anonymousReaders({})).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });
    }
  });
});

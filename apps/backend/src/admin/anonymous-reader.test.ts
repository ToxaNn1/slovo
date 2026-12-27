import { randomUUID } from 'node:crypto';

import { ANONYMOUS_READER_VISITS_PAGE_SIZE } from '@slovo/contracts/admin-api';
import { anonymousReaderKey } from '@slovo/server-core';
import { describe, expect, it } from 'vitest';

import { adminHeaders, signedInAdmin, testApp } from '../test-support';

/** A backend whose admin is on, with a signed-in Власник. */
async function ownerOn() {
  const backend = testApp();
  const owner = await signedInAdmin(backend, 'owner');
  return { ...backend, owner };
}

const unix = (iso: string) => String(Date.parse(iso) / 1000);

/** A reader PostHog keeps: its `readerSeen` row answered, and the head the page reads. */
function seenReader(backend: Awaited<ReturnType<typeof ownerOn>>) {
  const installId = randomUUID();
  const head = {
    installId,
    editionIds: ['pl', 'uk'],
    firstSeenAt: '2026-11-01T08:00:00.000Z',
    lastSeenAt: '2026-12-04T21:15:30.000Z',
    visits: 3,
    events: 57,
    platform: 'android' as const,
  };
  backend.posthog.answer('readerSeen', [
    {
      key: anonymousReaderKey({
        ...head,
        firstSeenAt: new Date(head.firstSeenAt),
        lastSeenAt: new Date(head.lastSeenAt),
      }),
      count: head.events,
    },
  ]);
  return { installId, head };
}

describe("one anonymous reader's page in Безпека", () => {
  it('reads the head of the reader by the Install id', async () => {
    const backend = await ownerOn();
    const { installId, head } = seenReader(backend);

    const { reader } = await backend.owner.client.admin.anonymousReader({ installId });

    expect(reader).toMatchObject(head);
  });

  it('asks PostHog of that reader alone, by the Install id', async () => {
    const backend = await ownerOn();
    const { installId } = seenReader(backend);

    await backend.owner.client.admin.anonymousReader({ installId });

    const asked = backend.posthog.asked.filter(({ kind }) => kind.startsWith('reader'));
    expect(asked.map(({ kind }) => kind).sort()).toEqual([
      'readerDevice',
      'readerEventsByDay',
      'readerGames',
      'readerScreens',
      'readerSeen',
      'readerTaps',
      'readerVisits',
    ]);
    for (const query of asked) expect(query).toMatchObject({ installId });
  });

  it('answers null for an Install id PostHog has no event of, and asks nothing more', async () => {
    const backend = await ownerOn();

    const answer = await backend.owner.client.admin.anonymousReader({ installId: randomUUID() });

    expect(answer.reader).toBeNull();
    expect(backend.posthog.asked.map(({ kind }) => kind)).toEqual(['readerSeen']);
  });

  it('lists the Visits newest first, when each began and how long it lasted, a page at a time', async () => {
    const backend = await ownerOn();
    const { installId } = seenReader(backend);
    const ends = Array.from({ length: ANONYMOUS_READER_VISITS_PAGE_SIZE + 2 }, (_, index) =>
      new Date(Date.UTC(2026, 11, 1, 10, index * 2)).toISOString(),
    );
    backend.posthog.answer(
      'readerVisits',
      ends.map((ended) => ({ key: `${unix(ended)} 60`, count: 1 })),
    );
    const newestFirst = ends
      .map((ended) => ({
        beganAt: new Date(Date.parse(ended) - 60_000).toISOString(),
        seconds: 60,
      }))
      .reverse();

    const first = await backend.owner.client.admin.anonymousReader({ installId });
    const second = await backend.owner.client.admin.anonymousReader({ installId, page: 2 });

    expect(first.reader?.visitPage).toEqual({
      visits: newestFirst.slice(0, ANONYMOUS_READER_VISITS_PAGE_SIZE),
      total: ANONYMOUS_READER_VISITS_PAGE_SIZE + 2,
    });
    expect(second.reader?.visitPage.visits).toEqual(
      newestFirst.slice(ANONYMOUS_READER_VISITS_PAGE_SIZE),
    );
  });

  it('leaves out a Visit of a length no Visit has', async () => {
    const backend = await ownerOn();
    const { installId } = seenReader(backend);
    const ended = unix('2026-12-04T21:15:30.000Z');
    backend.posthog.answer('readerVisits', [
      { key: `${ended} 86401`, count: 1 },
      { key: `${ended} 1000000000000000`, count: 1 },
      { key: `${'9'.repeat(30)} 30`, count: 1 },
      { key: `${ended} 30`, count: 1 },
    ]);

    const { reader } = await backend.owner.client.admin.anonymousReader({ installId });

    expect(reader?.visitPage).toEqual({
      visits: [{ beganAt: '2026-12-04T21:15:00.000Z', seconds: 30 }],
      total: 1,
    });
  });

  it('counts the screens and the taps, the most first', async () => {
    const backend = await ownerOn();
    const { installId } = seenReader(backend);
    backend.posthog.answer('readerScreens', [
      { key: '/entry/[id]', count: 4 },
      { key: '/', count: 9 },
    ]);
    backend.posthog.answer('readerTaps', [
      { key: '/ tab-games', count: 2 },
      { key: '/entry/[id] entry-favorite', count: 5 },
    ]);

    const { reader } = await backend.owner.client.admin.anonymousReader({ installId });

    expect(reader?.screens).toEqual([
      { screen: '/', count: 9 },
      { screen: '/entry/[id]', count: 4 },
    ]);
    expect(reader?.taps).toEqual([
      { screen: '/entry/[id]', control: 'entry-favorite', count: 5 },
      { screen: '/', control: 'tab-games', count: 2 },
    ]);
  });

  it('counts the Games of each Game Mode: started, finished, won', async () => {
    const backend = await ownerOn();
    const { installId } = seenReader(backend);
    backend.posthog.answer('readerGames', [
      { key: 'anagram gameStarted ', count: 5 },
      { key: 'anagram gameFinished won', count: 3 },
      { key: 'anagram gameFinished lost', count: 1 },
      { key: 'crossword gameStarted ', count: 1 },
    ]);

    const { reader } = await backend.owner.client.admin.anonymousReader({ installId });

    expect(reader?.games).toEqual([
      { mode: 'anagram', started: 5, finished: 4, won: 3 },
      { mode: 'crossword', started: 1, finished: 0, won: 0 },
    ]);
  });

  it('counts the events of each name by day, the newest day first', async () => {
    const backend = await ownerOn();
    const { installId } = seenReader(backend);
    backend.posthog.answer('readerEventsByDay', [
      { key: '2026-12-01 seen', count: 12 },
      { key: '2026-12-03 sessionStarted', count: 1 },
      { key: '2026-12-03 seen', count: 7 },
    ]);

    const { reader } = await backend.owner.client.admin.anonymousReader({ installId });

    expect(reader?.eventsByDay).toEqual([
      { day: '2026-12-03', event: 'seen', count: 7 },
      { day: '2026-12-03', event: 'sessionStarted', count: 1 },
      { day: '2026-12-01', event: 'seen', count: 12 },
    ]);
  });

  it('reads the device facts of the newest event, a fact the event lacked as null', async () => {
    const backend = await ownerOn();
    const { installId } = seenReader(backend);
    backend.posthog.answer('readerDevice', [
      { key: 'device iPhone 15 Pro', count: 1 },
      { key: 'os iOS 18.1', count: 1 },
      { key: 'app 1.4.0', count: 1 },
      { key: 'language uk-UA', count: 1 },
      { key: 'timeZone ', count: 1 },
      { key: 'screen 393×852', count: 1 },
    ]);

    const { reader } = await backend.owner.client.admin.anonymousReader({ installId });

    expect(reader?.device).toEqual({
      device: 'iPhone 15 Pro',
      osVersion: 'iOS 18.1',
      appVersion: '1.4.0',
      language: 'uk-UA',
      timeZone: null,
      screenSize: '393×852',
    });
  });

  it('reads the Variants of the A/B Feature Switches the Editions test, by feature', async () => {
    const backend = await ownerOn();
    const { installId } = seenReader(backend);
    const [edition] = (await backend.owner.client.admin.editions()).editions;
    const editionId = edition?.id ?? '';
    const { states } = await backend.owner.client.admin.switches({ editionId });
    const [feature = ''] = Object.keys(states);
    await backend.owner.client.admin.setRules({
      editionId,
      feature,
      rules: [{ id: 'ab', verdict: { variants: ['a', 'b'] }, targets: {} }],
      reason: 'An A/B test',
    });
    backend.posthog.answer('readerVariants', [{ key: `${feature} b`, count: 1 }]);

    const { reader } = await backend.owner.client.admin.anonymousReader({ installId });

    expect(reader?.variants).toEqual([{ feature, variant: 'b' }]);
    expect(backend.posthog.asked.find(({ kind }) => kind === 'readerVariants')).toMatchObject({
      installId,
      features: [feature],
    });
  });

  it('answers empty cards for a reader with no event of them', async () => {
    const backend = await ownerOn();
    const { installId } = seenReader(backend);

    const { reader } = await backend.owner.client.admin.anonymousReader({ installId });

    expect(reader).toMatchObject({
      visitPage: { visits: [], total: 0 },
      screens: [],
      taps: [],
      games: [],
      eventsByDay: [],
      device: null,
      variants: [],
    });
  });

  it('refuses as PostHog down while PostHog cannot answer', async () => {
    const backend = await ownerOn();
    const { installId } = seenReader(backend);
    backend.posthog.down(true);

    await expect(backend.owner.client.admin.anonymousReader({ installId })).rejects.toMatchObject({
      code: 'ANALYTICS_UNAVAILABLE',
      status: 503,
    });
  });

  it('writes nothing to the Action log for opening the page', async () => {
    const backend = await ownerOn();
    const { installId } = seenReader(backend);
    const before = (await backend.owner.client.admin.actions({})).actions;

    await backend.owner.client.admin.anonymousReader({ installId });

    expect((await backend.owner.client.admin.actions({})).actions).toEqual(before);
  });

  it('refuses an Адмін and an Агент', async () => {
    const backend = await ownerOn();
    const { installId } = seenReader(backend);
    const adminUser = await signedInAdmin(backend, 'admin');
    const { token } = await backend.owner.client.admin.issueAgentToken({
      name: `agent-${randomUUID().slice(0, 8)}`,
      reason: 'content',
    });
    const agent = backend.clientWith({ ...adminHeaders(), authorization: `Bearer ${token}` });

    for (const caller of [adminUser.client, agent]) {
      await expect(caller.admin.anonymousReader({ installId })).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });
    }
  });
});

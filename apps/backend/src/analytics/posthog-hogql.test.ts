import type { AnalyticsReaders } from '@slovo/contracts/admin-api';
import type { AnalyticsQuery } from '@slovo/server-core';
import { describe, expect, it } from 'vitest';

import { createPostHogClient, unavailablePostHog } from './posthog-client';

const settings = { apiKey: 'secret-key', projectId: '42', host: 'https://posthog.test' };

interface Sent {
  readonly url: string;
  readonly init: RequestInit | undefined;
  readonly sql: string;
  readonly values: Record<string, unknown>;
}

/** A PostHog client whose fetch keeps each request and answers `answer`. */
function recording(
  answer: () => Response | Promise<Response> = () => Response.json({ results: [] }),
) {
  const sent: Sent[] = [];
  const client = createPostHogClient(settings, (url, init) => {
    const body = sentBody(init?.body);
    sent.push({
      url: url instanceof Request ? url.url : url.toString(),
      init,
      sql: body.query.query,
      values: body.query.values,
    });
    return Promise.resolve(answer());
  });
  return { client, sent };
}

function sentBody(body: unknown): {
  query: { kind: string; query: string; values: Record<string, unknown> };
} {
  if (typeof body !== 'string') throw new Error('no body');
  const parsed: unknown = JSON.parse(body);
  if (
    typeof parsed === 'object' &&
    parsed !== null &&
    'query' in parsed &&
    typeof parsed.query === 'object' &&
    parsed.query !== null &&
    'kind' in parsed.query &&
    parsed.query.kind === 'HogQLQuery' &&
    'query' in parsed.query &&
    typeof parsed.query.query === 'string' &&
    'values' in parsed.query &&
    typeof parsed.query.values === 'object' &&
    parsed.query.values !== null
  )
    return {
      query: {
        kind: parsed.query.kind,
        query: parsed.query.query,
        values: Object.fromEntries(Object.entries(parsed.query.values)),
      },
    };
  throw new Error(`not a HogQL query: ${body}`);
}

const scope = {
  editionIds: ['uk', 'en'],
  period: { from: '2026-12-01', to: '2026-12-07' },
  readers: 'all',
  platform: 'all',
} as const;

/** Every read, each kind once. */
const everyQuery: AnalyticsQuery[] = [
  { ...scope, kind: 'snapshotStreak' },
  { ...scope, kind: 'snapshotFavorites' },
  { ...scope, kind: 'snapshotCollections' },
  { ...scope, kind: 'snapshotKnown' },
  { ...scope, kind: 'dailyGoalsChosen' },
  { ...scope, kind: 'dailyGoalsMetByDay' },
  { ...scope, kind: 'streaksBrokenByDay' },
  { ...scope, kind: 'freezesUsedByDay' },
  { ...scope, kind: 'breaksStartedByDay' },
  { ...scope, kind: 'levelsReached' },
  { ...scope, kind: 'badgesEarned' },
  { ...scope, kind: 'dailyCrosswordsByDay' },
  { ...scope, kind: 'reviewAnswers' },
  { ...scope, kind: 'quickQuestionAnswers' },
  { ...scope, kind: 'moodsChosen' },
  { ...scope, kind: 'moodsUnpickedByDay' },
  { ...scope, kind: 'moodsSkippedByDay' },
  { ...scope, kind: 'activeByDay' },
  { ...scope, kind: 'devices' },
  { ...scope, kind: 'appVersions' },
  { ...scope, kind: 'visitsByDay' },
  { ...scope, kind: 'visitSeconds' },
  { ...scope, kind: 'secondsByDay' },
  { ...scope, kind: 'seenByDay' },
  { ...scope, kind: 'retention' },
  { ...scope, kind: 'gamesStarted' },
  { ...scope, kind: 'gamesFinished' },
  { ...scope, kind: 'gamesWon' },
  { ...scope, kind: 'gameMedianSeconds' },
  { ...scope, kind: 'gameTotalSeconds' },
  { ...scope, kind: 'gameAbandonedSeconds' },
  { ...scope, kind: 'languages' },
  { ...scope, kind: 'timeZones' },
  { ...scope, kind: 'osVersions' },
  { ...scope, kind: 'screenSizes' },
  { ...scope, kind: 'signIns' },
  { ...scope, kind: 'notificationPermission' },
  { ...scope, kind: 'notificationsOpened' },
  { ...scope, kind: 'appOpenings' },
  { ...scope, kind: 'onboardingSteps' },
  { ...scope, kind: 'onboardingFinished' },
  { ...scope, kind: 'npsScores' },
  { ...scope, kind: 'marksByRarity' },
  { ...scope, kind: 'marksByCategory' },
  { ...scope, kind: 'marksByEntryKind' },
  { ...scope, kind: 'pronunciationsByEntryKind' },
  { ...scope, kind: 'historyOpensByEntryKind' },
  { ...scope, kind: 'favoritesAddedByEntryKind' },
  { ...scope, kind: 'favoritesRemovedByEntryKind' },
  { ...scope, kind: 'sharesByCard' },
  { ...scope, kind: 'searchesWithoutResultByLength' },
  { ...scope, kind: 'pronunciationsByNarratorVoice' },
  { ...scope, kind: 'dailyCrosswordSeconds' },
  { ...scope, kind: 'pickRounds' },
  { ...scope, kind: 'notificationHours' },
  { ...scope, kind: 'taps', limit: 7 },
  { ...scope, kind: 'screens', limit: 7 },
  { ...scope, kind: 'features', limit: 7 },
  { ...scope, kind: 'settingChoices', limit: 7 },
  { ...scope, kind: 'pickOptionShows', limit: 7 },
  { ...scope, kind: 'pickChoices', limit: 7 },
  { kind: 'readerSeen', editionIds: ['uk'], installId: 'install-1', limit: 9 },
  { kind: 'readerVisits', editionIds: ['uk'], installId: 'install-1', limit: 9 },
  { kind: 'readerScreens', editionIds: ['uk'], installId: 'install-1', limit: 9 },
  { kind: 'readerTaps', editionIds: ['uk'], installId: 'install-1', limit: 9 },
  { kind: 'readerGames', editionIds: ['uk'], installId: 'install-1', limit: 9 },
  { kind: 'readerEventsByDay', editionIds: ['uk'], installId: 'install-1', limit: 9 },
  { kind: 'readerDevice', editionIds: ['uk'], installId: 'install-1', limit: 9 },
  {
    kind: 'readerVariants',
    editionIds: ['uk'],
    installId: 'install-1',
    features: ['newGames', 'pickV2'],
  },
  { kind: 'variants', editionIds: ['uk'], readers: 'all', platform: 'all', feature: 'newGames' },
  { kind: 'anonymousReaders', editionIds: ['uk'] },
];

describe('the HogQL of every read', () => {
  it('is the one each read has always sent', async () => {
    const { client, sent } = recording();

    for (const query of everyQuery)
      await expect(client.query(query)).resolves.toEqual({ ok: true, rows: [] });

    const golden = everyQuery
      .map((query, index) => {
        const { sql, values } = sent[index] ?? { sql: '', values: {} };
        return `## ${query.kind}\n${sql}\n${JSON.stringify(values)}\n`;
      })
      .join('\n');
    await expect(golden).toMatchFileSnapshot('./__snapshots__/posthog-hogql.txt');
  });

  it.each<[AnalyticsReaders, string]>([
    ['all', 'AND true'],
    ['signedIn', "toString(properties.signedIn) = 'true'"],
    ['signedOut', "toString(properties.signedIn) = 'false'"],
  ])(
    'filters the readers %s of a read over a period and of a Variant read',
    async (readers, filter) => {
      const { client, sent } = recording();

      // One platform, so that the platform filter adds no `AND true` of its own.
      const platform = 'ios';
      await client.query({ ...scope, readers, platform, kind: 'activeByDay' });
      await client.query({ ...scope, readers, platform, kind: 'retention' });
      await client.query({
        kind: 'variants',
        editionIds: ['uk'],
        readers,
        platform,
        feature: 'newGames',
      });

      for (const { sql } of sent) expect(sql).toContain(filter);
      expect(sent[1]?.sql.split(filter)).toHaveLength(3);
    },
  );

  it('refuses a Variant read of a name that is not a Feature Switch', async () => {
    const { client, sent } = recording();

    for (const feature of ['1abc', 'new-games', "x') OR 1=1", 'abc ', ' abc', ''])
      await expect(
        client.query({
          kind: 'variants',
          editionIds: ['uk'],
          readers: 'all',
          platform: 'all',
          feature,
        }),
      ).rejects.toThrow(`not a Feature Switch: ${feature}`);
    await expect(
      client.query({
        kind: 'readerVariants',
        editionIds: ['uk'],
        installId: 'id',
        features: ['ok', 'no!'],
      }),
    ).rejects.toThrow('not a Feature Switch: no!');
    expect(sent).toHaveLength(0);
  });
});

describe('a read sent to PostHog', () => {
  it("posts the HogQL to the project's query API with the key", async () => {
    const { client, sent } = recording();

    await client.query({ ...scope, kind: 'devices' });

    expect(sent).toHaveLength(1);
    const [request] = sent;
    expect(request?.url).toBe('https://posthog.test/api/projects/42/query/');
    expect(request?.init?.method).toBe('POST');
    expect(request?.init?.headers).toEqual({
      authorization: 'Bearer secret-key',
      'content-type': 'application/json',
    });
    expect(request?.init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('answers each row as a key and a whole count, a missing key empty and a negative count 0', async () => {
    const { client } = recording(() =>
      Response.json({
        results: [
          ['ios', 3],
          [null, '2.6'],
          ['android', -4],
          ['web', 1.4],
        ],
      }),
    );

    await expect(client.query({ ...scope, kind: 'devices' })).resolves.toEqual({
      ok: true,
      rows: [
        { key: 'ios', count: 3 },
        { key: '', count: 3 },
        { key: 'android', count: 0 },
        { key: 'web', count: 1 },
      ],
    });
  });

  it('drops a row of an overlong key and bounds a count, so sums of counts stay whole', async () => {
    const { client } = recording(() =>
      Response.json({
        results: [
          ['a'.repeat(1001), 3],
          ['ios', 1e300],
        ],
      }),
    );

    await expect(client.query({ ...scope, kind: 'devices' })).resolves.toEqual({
      ok: true,
      rows: [{ key: 'ios', count: 1e11 }],
    });
  });

  it.each([
    ['a refusal', () => new Response('no', { status: 403 })],
    ['an answer of another shape', () => Response.json({ results: [['ios']] })],
    ['an answer without rows', () => Response.json({ error: 'x' })],
    ['an answer that is not JSON', () => new Response('<html>')],
    ['an unreachable PostHog', () => Promise.reject(new Error('offline'))],
  ])('answers that it cannot on %s', async (_name, answer) => {
    const { client } = recording(answer);

    await expect(client.query({ ...scope, kind: 'devices' })).resolves.toEqual({ ok: false });
  });

  it('cannot answer while no key is set', async () => {
    await expect(unavailablePostHog.query({ ...scope, kind: 'devices' })).resolves.toEqual({
      ok: false,
    });
  });
});

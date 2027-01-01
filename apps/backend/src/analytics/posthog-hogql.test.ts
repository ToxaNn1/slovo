import type { AnalyticsReaders } from '@slovo/contracts/admin-api';
import type { AnalyticsQuery } from '@slovo/server-core';
import { describe, expect, it } from 'vitest';

import { signedInAdmin, testApp } from '../test-support';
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

/** A figure's own query, asked over `scope` and, where it has a limit, with this one. */
interface FigureQuery {
  readonly figure: string;
  readonly limit?: number;
}

/** Every read, each figure and each special kind once. */
const everyQuery: (AnalyticsQuery | FigureQuery)[] = [
  { figure: 'snapshotStreak' },
  { figure: 'snapshotFavorites' },
  { figure: 'snapshotCollections' },
  { figure: 'snapshotKnown' },
  { figure: 'dailyGoalsChosen' },
  { figure: 'dailyGoalsMetByDay' },
  { figure: 'streaksBrokenByDay' },
  { figure: 'freezesUsedByDay' },
  { figure: 'breaksStartedByDay' },
  { figure: 'levelsReached' },
  { figure: 'badgesEarned' },
  { figure: 'dailyCrosswordsByDay' },
  { figure: 'reviewAnswers' },
  { figure: 'quickQuestionAnswers' },
  { figure: 'moodsChosen' },
  { figure: 'moodsUnpickedByDay' },
  { figure: 'moodsSkippedByDay' },
  { ...scope, kind: 'activeByDay' },
  { figure: 'devices' },
  { figure: 'appVersions' },
  { figure: 'visitsByDay' },
  { ...scope, kind: 'visitSeconds' },
  { figure: 'secondsByDay' },
  { figure: 'seenByDay' },
  { ...scope, kind: 'retention' },
  { figure: 'gamesStarted' },
  { figure: 'gamesFinished' },
  { figure: 'gamesWon' },
  { figure: 'gameMedianSeconds' },
  { figure: 'gameTotalSeconds' },
  { figure: 'gameAbandonedSeconds' },
  { figure: 'languages' },
  { figure: 'timeZones' },
  { figure: 'osVersions' },
  { ...scope, kind: 'screenSizes' },
  { figure: 'signIns' },
  { ...scope, kind: 'notificationPermission' },
  { figure: 'notificationsOpened' },
  { figure: 'appOpenings' },
  { figure: 'onboardingSteps' },
  { figure: 'onboardingFinished' },
  { figure: 'npsScores' },
  { figure: 'marksByRarity' },
  { figure: 'marksByCategory' },
  { figure: 'marksByEntryKind' },
  { figure: 'pronunciationsByEntryKind' },
  { figure: 'historyOpensByEntryKind' },
  { figure: 'favoritesAddedByEntryKind' },
  { figure: 'favoritesRemovedByEntryKind' },
  { figure: 'sharesByCard' },
  { figure: 'searchesWithoutResultByLength' },
  { figure: 'pronunciationsByNarratorVoice' },
  { ...scope, kind: 'dailyCrosswordSeconds' },
  { figure: 'pickRounds' },
  { ...scope, kind: 'notificationHours' },
  { figure: 'taps', limit: 7 },
  { figure: 'screens', limit: 7 },
  { figure: 'features', limit: 7 },
  { figure: 'settingChoices', limit: 7 },
  { ...scope, kind: 'pickOptionShows', limit: 7 },
  { figure: 'pickChoices', limit: 7 },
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

/** The queries the figures of every tab of Аналітика ask, by the figure, as the admin's reads send them. */
async function queriesOfFigures() {
  const app = testApp();
  const { client } = await signedInAdmin(app, 'owner');
  const over = { editionId: 'all', ...scope.period };
  await client.admin.analyticsOverview(over);
  await client.admin.analyticsAudience(over);
  await client.admin.analyticsGames(over);
  await client.admin.analyticsScreens(over);
  await client.admin.analyticsHabits(over);
  await client.admin.analyticsSnapshots(over);
  await client.admin.analyticsContentUse(over);
  await client.admin.analyticsOnboardingChoices(over);
  await client.admin.analyticsPickChoices(over);
  const figures = new Map<string, AnalyticsQuery>();
  for (const query of app.posthog.queries) {
    if (!('figure' in query)) continue;
    // One name for two questions would keep one of them out of the golden file.
    const named = figures.get(query.figure);
    if (named !== undefined && JSON.stringify(named) !== JSON.stringify(query))
      throw new Error(`two figures are named ${query.figure}`);
    figures.set(query.figure, query);
  }
  return figures;
}

describe('the HogQL of every read', () => {
  it('is the one each read has always sent', async () => {
    const { client, sent } = recording();
    const figures = await queriesOfFigures();
    const queries = everyQuery.map((query): AnalyticsQuery => {
      if ('kind' in query) return query;
      const asked = figures.get(query.figure);
      if (asked === undefined) throw new Error(`no tab asks ${query.figure}`);
      return { ...asked, ...scope, ...query };
    });
    const named = everyQuery.flatMap((query) => ('kind' in query ? [] : [query.figure]));
    expect([...figures.keys()].sort()).toEqual(named.sort());

    for (const query of queries)
      await expect(client.query(query)).resolves.toEqual({ ok: true, rows: [] });

    const golden = queries
      .map((query, index) => {
        const { sql, values } = sent[index] ?? { sql: '', values: {} };
        return `## ${'figure' in query ? query.figure : query.kind}\n${sql}\n${JSON.stringify(values)}\n`;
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

    await client.query({ ...scope, kind: 'activeByDay' });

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

    await expect(client.query({ ...scope, kind: 'activeByDay' })).resolves.toEqual({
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

    await expect(client.query({ ...scope, kind: 'activeByDay' })).resolves.toEqual({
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

    await expect(client.query({ ...scope, kind: 'activeByDay' })).resolves.toEqual({ ok: false });
  });

  it('cannot answer while no key is set', async () => {
    await expect(unavailablePostHog.query({ ...scope, kind: 'activeByDay' })).resolves.toEqual({
      ok: false,
    });
  });
});

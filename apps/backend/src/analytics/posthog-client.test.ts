import type { AnalyticsQuery } from '@slovo/server-core';
import { expect, it } from 'vitest';

import { createPostHogClient } from './posthog-client';

/** A PostHog client whose fetch keeps each request's body and answers no rows. */
function recording() {
  const bodies: string[] = [];
  const client = createPostHogClient(
    { apiKey: 'key', projectId: '1', host: 'https://posthog.test' },
    (_url, init) => {
      if (typeof init?.body === 'string') bodies.push(init.body);
      return Promise.resolve(Response.json({ results: [] }));
    },
  );
  return { client, bodies };
}

it("sends the Install id of every read of one reader's page as a value, once", async () => {
  const installId = "x' OR 1=1 --";
  const base = { editionIds: ['uk'], installId };
  const queries: AnalyticsQuery[] = [
    { kind: 'readerSeen', ...base, limit: 1 },
    { kind: 'readerVisits', ...base, limit: 10 },
    { kind: 'readerScreens', ...base, limit: 10 },
    { kind: 'readerTaps', ...base, limit: 10 },
    { kind: 'readerGames', ...base, limit: 10 },
    { kind: 'readerEventsByDay', ...base, limit: 10 },
    { kind: 'readerDevice', ...base, limit: 1 },
    { kind: 'readerVariants', ...base, features: ['newGames'] },
  ];
  const { client, bodies } = recording();

  for (const query of queries)
    await expect(client.query(query)).resolves.toEqual({ ok: true, rows: [] });

  expect(bodies).toHaveLength(queries.length);
  for (const body of bodies) {
    const sent: unknown = JSON.parse(body);
    expect(sent).toMatchObject({ query: { values: { installId } } });
    expect(body.split(JSON.stringify(installId).slice(1, -1))).toHaveLength(2);
  }
});

it('refuses a Variant read of a name that is not a Feature Switch', async () => {
  const { client } = recording();

  await expect(
    client.query({
      kind: 'readerVariants',
      editionIds: ['uk'],
      installId: 'id',
      features: ["x') OR 1=1"],
    }),
  ).rejects.toThrow('not a Feature Switch');
});

it("counts a platform's events by their `platform`, an older event's by PostHog's `$os_name` or `$os`", async () => {
  const { client, bodies } = recording();
  const scope = {
    kind: 'activeByDay',
    editionIds: ['uk'],
    period: { from: '2026-11-01', to: '2026-11-07' },
    readers: 'all',
  } as const;

  await client.query({ ...scope, platform: 'android' });
  await client.query({ ...scope, platform: 'all' });

  const [android = '', all = ''] = bodies;
  expect(android).toContain('properties.platform');
  expect(android).toContain('properties.$os_name');
  expect(android).toContain('properties.$os)');
  expect(android).toContain("= 'android'");
  expect(all).not.toContain('properties.$os');
});

it("reads an anonymous reader's platform by `platform`, else PostHog's `$os_name` or `$os`", async () => {
  const { client, bodies } = recording();

  await client.query({ kind: 'anonymousReaders', editionIds: ['uk'] });

  const [body = ''] = bodies;
  expect(body).toContain(
    'argMaxIf(toString(properties.$os_name), timestamp, properties.$os_name IS NOT NULL)',
  );
  expect(body).toContain(
    'argMaxIf(toString(properties.$os), timestamp, properties.$os IS NOT NULL)',
  );
});

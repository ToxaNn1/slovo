import { describe, expect, it } from 'vitest';

import { createWebAnalyticsClient } from './web-analytics';

const SETTINGS = { token: 'cf-token', accountId: 'c95facab0bc7cea079e165b75dff2c87' };
const PERIOD = { from: '2026-10-31', to: '2026-11-29' };

/** A fetch that answers every request the body with the status, and keeps the requests asked. */
function fetchAnswering(status: number, body: unknown) {
  const asked: Request[] = [];
  const fetch: typeof globalThis.fetch = (input, init) => {
    asked.push(new Request(input, init));
    return Promise.resolve(Response.json(body, { status }));
  };
  return { asked, fetch };
}

const group = (count: number, visits: number, dimensions?: Record<string, string>) => ({
  count,
  sum: { visits },
  ...(dimensions === undefined ? {} : { dimensions }),
});

const ANSWER = {
  data: {
    viewer: {
      accounts: [
        {
          total: [group(150, 50)],
          byDay: [group(60, 20, { date: '2026-11-28' }), group(90, 30, { date: '2026-11-29' })],
          pages: [group(120, 40, { requestPath: '/' }), group(30, 10, { requestPath: '/privacy' })],
          referrers: [
            group(90, 30, { refererHost: 'www.google.com' }),
            group(60, 20, { refererHost: '' }),
          ],
          countries: [group(150, 50, { countryName: 'UA' })],
        },
      ],
    },
  },
  errors: null,
};

describe('the Cloudflare Web Analytics client', () => {
  it("reads the account's visits of the period, bots left out, in one GraphQL query", async () => {
    const { asked, fetch } = fetchAnswering(200, ANSWER);

    expect(await createWebAnalyticsClient(SETTINGS, fetch).read(PERIOD)).toEqual({
      ok: true,
      value: {
        visits: 50,
        pageViews: 150,
        visitsByDay: [
          { key: '2026-11-28', count: 20 },
          { key: '2026-11-29', count: 30 },
        ],
        pages: [
          { key: '/', count: 120 },
          { key: '/privacy', count: 30 },
        ],
        referrers: [
          { key: 'www.google.com', count: 30 },
          { key: '', count: 20 },
        ],
        countries: [{ key: 'UA', count: 50 }],
      },
    });
    expect(asked).toHaveLength(1);
    const [request] = asked;
    expect(request?.url).toBe('https://api.cloudflare.com/client/v4/graphql');
    expect(request?.method).toBe('POST');
    expect(request?.headers.get('authorization')).toBe('Bearer cf-token');
    const body = (await request?.json()) as { query: string; variables: unknown };
    expect(body.variables).toEqual({ accountTag: SETTINGS.accountId, ...PERIOD });
    expect(body.query).toContain('rumPageloadEventsAdaptiveGroups');
    expect(body.query).toContain('bot: 0');
  });

  it('answers no visits for a period Cloudflare has nothing of', async () => {
    const empty = {
      data: {
        viewer: {
          accounts: [{ total: [], byDay: [], pages: [], referrers: [], countries: [] }],
        },
      },
    };

    expect(
      await createWebAnalyticsClient(SETTINGS, fetchAnswering(200, empty).fetch).read(PERIOD),
    ).toEqual({
      ok: true,
      value: { visits: 0, pageViews: 0, visitsByDay: [], pages: [], referrers: [], countries: [] },
    });
  });

  it('answers that it cannot on a refusal, a GraphQL error, an unknown account or no network', async () => {
    const read = (fetch: typeof globalThis.fetch) =>
      createWebAnalyticsClient(SETTINGS, fetch).read(PERIOD);

    expect(await read(fetchAnswering(403, {}).fetch)).toEqual({ ok: false });
    expect(
      await read(
        fetchAnswering(200, { data: null, errors: [{ message: 'not authorized' }] }).fetch,
      ),
    ).toEqual({ ok: false });
    expect(await read(fetchAnswering(200, { data: { viewer: { accounts: [] } } }).fetch)).toEqual({
      ok: false,
    });
    const offline: typeof globalThis.fetch = () => Promise.reject(new TypeError('fetch failed'));
    expect(await read(offline)).toEqual({ ok: false });
  });
});

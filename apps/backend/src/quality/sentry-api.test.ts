import { describe, expect, it } from 'vitest';
import { createSentryApi, NEW_ISSUES_MAX_PAGES } from './sentry-api';

const now = new Date('2026-11-09T12:00:00.000Z');
const window = { from: new Date('2026-11-08T12:00:00.000Z'), to: now };

/** A Sentry API that answers every request with the response, keeping what was asked. */
function sentryAnswering(answer: () => Response) {
  const asked: { url: URL; signal: AbortSignal | null | undefined }[] = [];
  const sentry = createSentryApi({
    token: 'token',
    org: 'org',
    appProject: '1',
    backendProject: '2',
    clock: { now: () => now },
    fetch: (url, init) => {
      asked.push({ url: new URL(url instanceof Request ? url.url : url), signal: init?.signal });
      return Promise.resolve(answer());
    },
  });
  return { sentry, asked };
}

const json = (body: unknown) => Response.json(body);

describe('the Sentry API', () => {
  it('reads production alone: the development, beta and staging events stay out', async () => {
    const reads = [
      'crashFree',
      'crashFreeUsers',
      'crashes',
      'errors',
      'newIssues',
      'newIssueEvents',
      'backendErrorRate',
      'backendP95',
      'appStart',
    ] as const;
    for (const read of reads) {
      const { sentry, asked } = sentryAnswering(() => json({ data: [], groups: [] }));
      await sentry.read(read, window);
      expect(asked.length).toBeGreaterThan(0);
      for (const { url } of asked)
        expect(url.searchParams.getAll('environment')).toEqual(['production']);
    }
  });

  it('reads the numbers of each endpoint, a crash-free rate in percent', async () => {
    const { sentry } = sentryAnswering(() => json({ data: [{ 'count()': 7 }] }));
    expect(await sentry.read('errors', window)).toEqual({ ok: true, value: 7 });

    const sessions = sentryAnswering(() =>
      json({ groups: [{ by: {}, totals: { 'crash_free_rate(session)': 0.995 } }] }),
    );
    expect(await sessions.sentry.read('crashFree', window)).toEqual({ ok: true, value: 99.5 });

    const users = sentryAnswering(() =>
      json({ groups: [{ by: {}, totals: { 'crash_free_rate(user)': 0.998 } }] }),
    );
    expect(await users.sentry.read('crashFreeUsers', window)).toEqual({ ok: true, value: 99.8 });

    const issues = sentryAnswering(() => json([{ count: '12' }, { count: '3' }]));
    expect(await issues.sentry.read('newIssues', window)).toEqual({ ok: true, value: 2 });
    expect(await issues.sentry.read('newIssueEvents', window)).toEqual({ ok: true, value: 12 });
  });

  it('counts the new issues of every page, following the cursor', async () => {
    const link = (cursor: string, results: boolean) =>
      `<https://sentry.io/api/0/organizations/org/issues/?cursor=${cursor}>; rel="next"; results="${String(results)}"; cursor="${cursor}"`;
    const pages = new Map([
      [null, { rows: 100, link: link('0:100:0', true) }],
      ['0:100:0', { rows: 5, link: link('0:200:0', false) }],
    ]);
    const sentry = createSentryApi({
      token: 'token',
      org: 'org',
      appProject: '1',
      backendProject: '2',
      clock: { now: () => now },
      fetch: (url) => {
        const cursor = url instanceof URL ? url.searchParams.get('cursor') : null;
        const page = pages.get(cursor);
        if (page === undefined) return Promise.resolve(new Response('', { status: 404 }));
        const body = Array.from({ length: page.rows }, () => ({ count: '1' }));
        return Promise.resolve(Response.json(body, { headers: { link: page.link } }));
      },
    });

    expect(await sentry.read('newIssues', window)).toEqual({ ok: true, value: 105 });
  });

  it('stops counting new issues at a cap of pages, so one read never spends the API limit', async () => {
    let fetched = 0;
    const sentry = createSentryApi({
      token: 'token',
      org: 'org',
      appProject: '1',
      backendProject: '2',
      clock: { now: () => now },
      fetch: () => {
        fetched += 1;
        const cursor = `0:${String(fetched * 100)}:0`;
        const body = Array.from({ length: 100 }, () => ({ count: '1' }));
        return Promise.resolve(
          Response.json(body, {
            headers: {
              link: `<https://sentry.io/api/0/organizations/org/issues/?cursor=${cursor}>; rel="next"; results="true"; cursor="${cursor}"`,
            },
          }),
        );
      },
    });

    expect(await sentry.read('newIssues', window)).toEqual({
      ok: true,
      atLeast: NEW_ISSUES_MAX_PAGES * 100,
    });
    expect(fetched).toBe(NEW_ISSUES_MAX_PAGES);
  });

  /** A Sentry API that answers by the endpoint and the fields asked. */
  function sentryOfAnswers(answer: (path: string, fields: readonly string[]) => unknown) {
    const asked: { path: string; fields: readonly string[] }[] = [];
    const sentry = createSentryApi({
      token: 'token',
      org: 'org',
      appProject: '1',
      backendProject: '2',
      clock: { now: () => now },
      fetch: (url) => {
        const { pathname, searchParams } = new URL(url instanceof Request ? url.url : url);
        const path = pathname.split('/').at(-2) ?? '';
        const fields = searchParams.getAll('field');
        asked.push({ path, fields });
        return Promise.resolve(json(answer(path, fields)));
      },
    });
    return { sentry, asked };
  }

  it.each([
    ['backendP95', 'is_transaction:true'],
    ['appStart', 'is_transaction:true span.op:app.start app.vitals.start.type:cold'],
  ] as const)('answers no data, never 0, for %s over no transactions', async (read, query) => {
    const field = 'p95(span.duration)';
    const none = sentryOfAnswers(() => ({ data: [{ 'count()': 0, [field]: 0 }] }));
    expect(await none.sentry.read(read, window)).toEqual({ ok: true, value: null });
    expect(none.asked).toEqual([{ path: 'events', fields: ['count()', field] }]);

    const some = sentryOfAnswers(() => ({ data: [{ 'count()': 42, [field]: 180 }] }));
    expect(await some.sentry.read(read, window)).toEqual({ ok: true, value: 180 });

    const { sentry, asked } = sentryAnswering(() => json({ data: [] }));
    await sentry.read(read, window);
    expect(asked[0]?.url.searchParams.get('dataset')).toBe('spans');
    expect(asked[0]?.url.searchParams.get('query')).toBe(query);
  });

  it('reads the 5xx share of the backend from the spans, the dataset Sentry still answers', async () => {
    const sentry = createSentryApi({
      token: 'token',
      org: 'org',
      appProject: '1',
      backendProject: '2',
      clock: { now: () => now },
      fetch: (url) => {
        const { searchParams } = new URL(url instanceof Request ? url.url : url);
        if (searchParams.get('dataset') !== 'spans')
          return Promise.resolve(new Response('', { status: 410 }));
        const failed = searchParams.get('query')?.includes('http.response.status_code:>=500');
        return Promise.resolve(json({ data: [{ 'count()': failed === true ? 5 : 200 }] }));
      },
    });
    expect(await sentry.read('backendErrorRate', window)).toEqual({ ok: true, value: 2.5 });
  });

  it('answers no data for crashes and errors while the app had no sessions, and 0 once it had', async () => {
    const quiet = sentryOfAnswers((path) =>
      path === 'sessions' ? { groups: [] } : { data: [{ 'count()': 0 }] },
    );
    expect(await quiet.sentry.read('crashes', window)).toEqual({ ok: true, value: null });
    expect(await quiet.sentry.read('errors', window)).toEqual({ ok: true, value: null });

    const healthy = sentryOfAnswers((path) =>
      path === 'sessions'
        ? { groups: [{ by: { 'session.status': 'healthy' }, totals: { 'sum(session)': 10 } }] }
        : { data: [{ 'count()': 0 }] },
    );
    expect(await healthy.sentry.read('crashes', window)).toEqual({ ok: true, value: 0 });
    expect(await healthy.sentry.read('errors', window)).toEqual({ ok: true, value: 0 });
  });

  it.each([
    ['a body that is not JSON', () => new Response('<html>Bad gateway</html>')],
    ['a truncated body', () => new Response('{"data": [')],
    ['a body of another shape', () => json({ data: 'none' })],
    ['an answer of another shape', () => json({ rows: [] })],
  ])('answers unavailable to %s', async (_, answer) => {
    const { sentry } = sentryAnswering(answer);
    for (const read of ['errors', 'crashes', 'newIssues', 'newIssueEvents'] as const) {
      expect(await sentry.read(read, window)).toEqual({ ok: false, reason: 'unavailable' });
    }
  });

  it('gives up on a request that hangs', async () => {
    const { sentry, asked } = sentryAnswering(() => json({ data: [] }));
    await sentry.read('errors', window);
    expect(asked[0]?.signal).toBeInstanceOf(AbortSignal);
  });

  it('answers rate-limited until the Retry-After of the clock, or a minute on', async () => {
    const limited = sentryAnswering(
      () => new Response(null, { status: 429, headers: { 'retry-after': '30' } }),
    );
    expect(await limited.sentry.read('errors', window)).toEqual({
      ok: false,
      reason: 'rate-limited',
      retryAt: new Date(now.getTime() + 30_000),
    });

    const bare = sentryAnswering(() => new Response(null, { status: 429 }));
    expect(await bare.sentry.read('errors', window)).toEqual({
      ok: false,
      reason: 'rate-limited',
      retryAt: new Date(now.getTime() + 60_000),
    });
  });
});

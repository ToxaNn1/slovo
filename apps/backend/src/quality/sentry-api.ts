import type {
  Clock,
  SentryAlertRead,
  SentryAnswer,
  SentryRead,
  SentryReader,
} from '@slovo/server-core';
import { z } from 'zod';

/** Where and how Якість reads Sentry's REST API. */
export interface SentryApiOptions {
  readonly token: string;
  readonly org: string;
  /** The numeric id of the app's project. */
  readonly appProject: string;
  /** The numeric id of the backend's project. */
  readonly backendProject: string;
  /** The time a rate limit's `Retry-After` counts from. */
  readonly clock: Clock;
  readonly fetch?: typeof fetch;
  readonly baseUrl?: string;
}

/** Answers `unavailable` to every read: Sentry is not set up. */
const unsetSentry: SentryReader = {
  read: () => Promise.resolve({ ok: false, reason: 'unavailable' }),
};

/**
 * The one environment every read counts: the store build's and the
 * production Deployment's. Development, beta and staging events stay out.
 */
const SENTRY_ENVIRONMENT = 'production';

/** How long a read waits for Sentry before it answers unavailable. */
const TIMEOUT_MS = 10_000;

/**
 * The most pages of new issues one read follows: 1000 issues, far past any
 * limit Якість judges, so a crash storm does not spend Sentry's API limit.
 */
export const NEW_ISSUES_MAX_PAGES = 10;

/**
 * The transactions among the spans: a trace's root spans. Sentry closed its
 * `transactions` dataset (410 Gone), so the spans answer for them.
 */
const TRANSACTIONS = 'is_transaction:true';
/** The app's cold starts, each a transaction of its own. */
const COLD_STARTS = `${TRANSACTIONS} span.op:app.start app.vitals.start.type:cold`;

const RowSchema = z.record(z.string(), z.unknown());

/** A Discover query's rows of its fields. */
const EventsSchema = z.object({ data: z.array(RowSchema) });

/** The session totals, by group. */
const SessionsSchema = z.object({
  groups: z.array(z.object({ by: RowSchema.optional(), totals: RowSchema })),
});

/** The issues, each with its count of events, which Sentry writes as a string. */
const IssuesSchema = z.array(z.object({ count: z.union([z.string(), z.number()]).optional() }));

type Failure = Exclude<SentryAnswer, { ok: true }>;

const numberOr = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/** The Sentry reads of the environment's token, organization and projects, or none while one is unset. */
export function sentryOf(
  {
    SENTRY_AUTH_TOKEN,
    SENTRY_ORG,
    SENTRY_APP_PROJECT,
    SENTRY_BACKEND_PROJECT,
  }: {
    readonly SENTRY_AUTH_TOKEN?: string | undefined;
    readonly SENTRY_ORG?: string | undefined;
    readonly SENTRY_APP_PROJECT?: string | undefined;
    readonly SENTRY_BACKEND_PROJECT?: string | undefined;
  },
  clock: Clock,
): SentryReader {
  return SENTRY_AUTH_TOKEN === undefined ||
    SENTRY_ORG === undefined ||
    SENTRY_APP_PROJECT === undefined ||
    SENTRY_BACKEND_PROJECT === undefined
    ? unsetSentry
    : createSentryApi({
        token: SENTRY_AUTH_TOKEN,
        org: SENTRY_ORG,
        appProject: SENTRY_APP_PROJECT,
        backendProject: SENTRY_BACKEND_PROJECT,
        clock,
      });
}

/**
 * Reads Якість's numbers of Sentry's REST API. A 429 answers rate-limited
 * until its `Retry-After`, or `X-Sentry-Rate-Limit-Reset`, or a minute on;
 * an answer that fails, hangs or comes in another shape answers unavailable.
 * Every read counts the `production` environment alone. Neither the app nor
 * the backend sends an Edition tag (ADR 0048), so every read covers every
 * Edition. The p95 and app start read a sample of transactions, and answer
 * `null` over none.
 */
/** The cursor of the next page a Sentry `Link` header names, or none when it holds no results. */
function nextCursor(link: string | null): string | null {
  const next = link?.split(',').find((part) => part.includes('rel="next"'));
  if (next?.includes('results="true"') !== true) return null;
  return /cursor="([^"]+)"/.exec(next)?.[1] ?? null;
}

export function createSentryApi({
  token,
  org,
  appProject,
  backendProject,
  clock,
  fetch: fetchWith = fetch,
  baseUrl = 'https://sentry.io',
}: SentryApiOptions): SentryReader {
  async function get<T>(
    path: string,
    params: Record<string, string | readonly string[]>,
    schema: z.ZodType<T>,
  ): Promise<{ readonly ok: true; readonly body: T; readonly next: string | null } | Failure> {
    const url = new URL(`/api/0/organizations/${encodeURIComponent(org)}/${path}/`, baseUrl);
    for (const [name, value] of Object.entries(params)) {
      for (const one of typeof value === 'string' ? [value] : value)
        url.searchParams.append(name, one);
    }
    url.searchParams.set('environment', SENTRY_ENVIRONMENT);
    try {
      const response = await fetchWith(url, {
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.status === 429) {
        const seconds = Number(response.headers.get('retry-after'));
        const reset = Number(response.headers.get('x-sentry-rate-limit-reset'));
        const now = clock.now().getTime();
        const retryAt =
          seconds > 0
            ? new Date(now + seconds * 1000)
            : reset > 0
              ? new Date(reset * 1000)
              : new Date(now + 60_000);
        return { ok: false, reason: 'rate-limited', retryAt };
      }
      if (!response.ok) return { ok: false, reason: 'unavailable' };
      const parsed = schema.safeParse(await response.json());
      return parsed.success
        ? { ok: true, body: parsed.data, next: nextCursor(response.headers.get('link')) }
        : { ok: false, reason: 'unavailable' };
    } catch {
      return { ok: false, reason: 'unavailable' };
    }
  }

  /** The first row's field of a Discover query. */
  async function discover(
    project: string,
    field: string,
    query: string,
    dataset: string,
    window: Window,
  ) {
    const answer = await get('events', { ...window, project, field, query, dataset }, EventsSchema);
    if (!answer.ok) return answer;
    return { ok: true, value: numberOr(answer.body.data[0]?.[field]) } as const;
  }

  /**
   * The p95 duration of the project's transactions the query matches, or `null` over none: Sentry
   * answers 0 for a percentile of no rows, which would read as a real 0 ms.
   */
  async function percentile(project: string, query: string, window: Window) {
    const field = 'p95(span.duration)';
    const answer = await get(
      'events',
      {
        ...window,
        project,
        field: ['count()', field],
        query,
        dataset: 'spans',
      },
      EventsSchema,
    );
    if (!answer.ok) return answer;
    const [row] = answer.body.data;
    const count = numberOr(row?.['count()']);
    return {
      ok: true,
      value: count === null || count === 0 ? null : numberOr(row?.[field]),
    } as const;
  }

  /** The app's errors, or `null` while the app had no sessions, so a quiet period never reads as 0. */
  async function errors(window: Window): Promise<SentryAnswer> {
    const counted = await discover(appProject, 'count()', 'event.type:error', 'errors', window);
    if (!counted.ok || counted.value !== 0) return counted;
    const sessions = await sessionTotal(window, 'sum(session)');
    if (!sessions.ok) return sessions;
    const none = 'value' in sessions && (sessions.value === null || sessions.value === 0);
    return { ok: true, value: none ? null : 0 };
  }

  async function sessionTotal(
    window: Window,
    field: string,
    status?: string,
  ): Promise<SentryAnswer> {
    const answer = await get(
      'sessions',
      {
        ...window,
        project: appProject,
        field,
        ...(status === undefined ? {} : { groupBy: 'session.status' }),
      },
      SessionsSchema,
    );
    if (!answer.ok) return answer;
    const { groups } = answer.body;
    const group =
      status === undefined
        ? groups[0]
        : groups.find((row) => row.by?.['session.status'] === status);
    const value = numberOr(group?.totals[field]);
    // No session at all is no data; no group of the status among others is none of
    // them. A crash-free rate comes as a share, Якість shows percent.
    if (value === null)
      return { ok: true, value: status === undefined || groups.length === 0 ? null : 0 };
    return { ok: true, value: field.startsWith('crash_free') ? value * 100 : value };
  }

  /** The app issues first seen in the window, a page of 100 at a time, up to `NEW_ISSUES_MAX_PAGES`. */
  async function newIssues(window: Window): Promise<SentryAnswer> {
    const params = {
      project: appProject,
      query: `firstSeen:>=${window.start} firstSeen:<=${window.end}`,
      limit: '100',
    };
    const page = (cursor: string | null) =>
      get('issues', cursor === null ? params : { ...params, cursor }, IssuesSchema);
    let answer = await page(null);
    let count = 0;
    for (let pages = 1; answer.ok; pages += 1) {
      count += answer.body.length;
      if (answer.next === null) return { ok: true, value: count };
      // More pages wait: Sentry has at least this many.
      if (pages === NEW_ISSUES_MAX_PAGES) return { ok: true, atLeast: count };
      answer = await page(answer.next);
    }
    return answer;
  }

  /** The most events of an app issue first seen in the window. */
  async function newIssueEvents(window: Window): Promise<SentryAnswer> {
    const answer = await get(
      'issues',
      {
        project: appProject,
        query: `firstSeen:>=${window.start} firstSeen:<=${window.end}`,
        sort: 'freq',
        limit: '1',
      },
      IssuesSchema,
    );
    if (!answer.ok) return answer;
    const [top] = answer.body;
    return { ok: true, value: top === undefined ? 0 : numberOr(Number(top.count)) };
  }

  /** The backend's transactions answered 5xx, in percent of all, or `null` with none. */
  async function backendErrorRate(window: Window): Promise<SentryAnswer> {
    const count = (query: string) => discover(backendProject, 'count()', query, 'spans', window);
    const all = await count(TRANSACTIONS);
    if (!all.ok) return all;
    const failed = await count(`${TRANSACTIONS} http.response.status_code:>=500`);
    if (!failed.ok) return failed;
    if (all.value === null || all.value === 0) return { ok: true, value: null };
    return { ok: true, value: ((failed.value ?? 0) / all.value) * 100 };
  }

  const reads: Record<SentryRead | SentryAlertRead, (window: Window) => Promise<SentryAnswer>> = {
    newIssueEvents,
    backendErrorRate,
    crashFree: (window) => sessionTotal(window, 'crash_free_rate(session)'),
    crashFreeUsers: (window) => sessionTotal(window, 'crash_free_rate(user)'),
    crashes: (window) => sessionTotal(window, 'sum(session)', 'crashed'),
    errors,
    newIssues,
    backendP95: (window) => percentile(backendProject, TRANSACTIONS, window),
    appStart: (window) => percentile(appProject, COLD_STARTS, window),
  };

  return {
    read: (read, { from, to }) => reads[read]({ start: from.toISOString(), end: to.toISOString() }),
  };
}

interface Window extends Record<string, string> {
  readonly start: string;
  readonly end: string;
}

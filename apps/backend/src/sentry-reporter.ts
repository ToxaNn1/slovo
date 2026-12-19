import type { NodeOptions } from '@sentry/node';

import { noErrorReporter, type ErrorReporter } from './error-reporter';
import { noRequestTimings, type RequestTimings } from './request-timings';

/**
 * The share of served requests sent to Sentry as transactions, which Якість's
 * p95 and the 5xx alert read (ADR 0048). A sample keeps the 5xx share
 * unbiased and the spans well under half of the plan's monthly quota.
 */
const BACKEND_TRACES_SAMPLE_RATE = 0.2;

/** What the backend sends Sentry: the reports of unexpected failures and the timings of served requests. */
export type SentryReporter = ErrorReporter &
  RequestTimings & {
    /** Waits for what was sent to leave, as a command does before it exits. */
    flush(): Promise<void>;
  };

/** How long a command waits for its reports to leave before it exits. */
const FLUSH_TIMEOUT_MS = 5_000;

/**
 * The reporter that sends each report and a sample of the served requests
 * to Sentry, or none when there is no DSN. Sentry gets only what the backend
 * builds: none of its integrations runs, so it reads no request, header,
 * body, IP address or user of its own and keeps no breadcrumbs; a served
 * request is a transaction of its route's pattern and status alone. Its SDK
 * loads only with a DSN. Each event carries the environment of its
 * Deployment, `production` or `staging`. A test gives a `transport` that
 * keeps what would be sent, and the rate.
 */
export async function createSentryReporter(
  dsn: string | undefined,
  environment: 'production' | 'staging',
  {
    transport,
    tracesSampleRate = BACKEND_TRACES_SAMPLE_RATE,
  }: Pick<NodeOptions, 'transport' | 'tracesSampleRate'> = {},
): Promise<SentryReporter> {
  if (dsn === undefined)
    return { ...noErrorReporter, ...noRequestTimings, flush: () => Promise.resolve() };
  const Sentry = await import('@sentry/node');
  Sentry.init({
    dsn,
    environment,
    ...(transport === undefined ? {} : { transport }),
    defaultIntegrations: false,
    enableRuntimeChannelInjection: false,
    includeServerName: false,
    tracesSampleRate,
    // Whole transactions, which Якість's Discover queries read and the guard
    // below sees whole; streamed spans would carry the scope's user.
    traceLifecycle: 'static',
    // The backend propagates no trace to any service it calls.
    tracePropagationTargets: [],
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
    beforeBreadcrumb: () => null,
    // A second guard: an event carries the report or the timing and nothing else.
    beforeSend: ({ request: _request, user: _user, breadcrumbs: _breadcrumbs, ...event }) => event,
  });
  // The same guard on a transaction, which `beforeSend` never sees.
  Sentry.getGlobalScope().addEventProcessor((event) =>
    event.type === 'transaction'
      ? (({ request: _request, user: _user, breadcrumbs: _breadcrumbs, ...rest }) => rest)(event)
      : event,
  );
  return {
    async flush() {
      await Sentry.flush(FLUSH_TIMEOUT_MS);
    },
    report({ name, message, stack, requestId }) {
      const error = new Error(message);
      error.name = name;
      error.stack = `${name}: ${message}${stack}`;
      Sentry.captureException(error, { tags: { requestId } });
    },
    served({ route, status, startedAt, ms }) {
      // A scope of its own, as Sentry's HTTP integration keeps per request:
      // the response's status is where Discover reads `http.status_code`.
      Sentry.withIsolationScope((scope) => {
        scope.setContext('response', { status_code: status });
        const span = Sentry.startInactiveSpan({
          name: route,
          op: 'http.server',
          startTime: startedAt,
          // A root span of its own, sent as a transaction.
          parentSpan: null,
        });
        Sentry.setHttpStatus(span, status);
        span.end(startedAt + ms);
      });
    },
  };
}

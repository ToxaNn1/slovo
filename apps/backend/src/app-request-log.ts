import type { Clock } from '@slovo/server-core';
import type { Hono } from 'hono';
import { requestId } from 'hono/request-id';
import { routePath } from 'hono/route';
import type { Logger } from 'pino';

import { HEALTH_PATH, type AppEnv } from './app-env';
import type { RequestTimings } from './request-timings';

/** What the request log is built from. */
export interface RequestLogDependencies {
  readonly clock: Clock;
  readonly logger: Logger;
  readonly timings: RequestTimings;
}

/** The path with every part that names an email taken out: the admin's paths name people. */
const withoutEmails = (path: string) =>
  path
    .split('/')
    .map((part) => (/@|%40/i.test(part) ? '[email]' : part))
    .join('/');

/**
 * Takes the request's x-request-id, or makes one, and sends it back. Every
 * log line of a request carries its id; one line sums it up. Every request
 * but the health check is timed by its route's pattern, never its path.
 */
export function useRequestLog(
  app: Hono<AppEnv>,
  { clock, logger, timings }: RequestLogDependencies,
) {
  app.use(requestId({ headerName: 'x-request-id' }));
  app.use(async (c, next) => {
    const started = clock.now().getTime();
    const requestLogger = logger.child({ requestId: c.var.requestId });
    c.set('logger', requestLogger);
    await next();
    const ms = clock.now().getTime() - started;
    const { status } = c.res;
    const path = withoutEmails(c.req.path);
    requestLogger.info({ method: c.req.method, path, status, ms }, 'request');
    if (c.req.path !== HEALTH_PATH) {
      timings.served({
        route: `${c.req.method} ${routePath(c)}`,
        status,
        startedAt: started,
        ms,
      });
    }
  });
}

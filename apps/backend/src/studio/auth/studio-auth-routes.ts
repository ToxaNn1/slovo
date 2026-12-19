import {
  SESSION_ROUTES,
  STUDIO_SESSION_COOKIE,
  STUDIO_WRITE_HEADER,
  type StudioSession,
} from '@slovo/contracts/studio';
import type { Clock, RateLimits } from '@slovo/server-core';
import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { deleteCookie, setCookie } from 'hono/cookie';
import { parse } from 'hono/utils/cookie';

import type { StudioAuth } from './studio-auth';

type RequestLimit = Parameters<RateLimits['take']>[1];

/** Every studio API request from one IP address. */
const STUDIO_API_LIMIT: RequestLimit = { requests: 300, windowSeconds: 60 };
/** Sign-ins from one IP address: each runs scrypt, so far fewer. */
const STUDIO_SIGN_IN_LIMIT: RequestLimit = { requests: 10, windowSeconds: 60 };

/** The studio's connection: its client's IP address, as the backend found it. */
export interface StudioBindings {
  readonly studioIp: string;
}
export interface StudioEnv {
  Bindings: StudioBindings;
  Variables: { studioToken: string };
}

const READS = new Set(['GET', 'HEAD', 'OPTIONS']);
/** The largest sign-in body read: a password and its JSON. */
const SIGN_IN_BYTES = 4 * 1024;

/**
 * The studio API's door (spec #2242): its rate limits per IP address, the
 * `x-studio` header on every write, the session routes at `/session`, and the
 * session every other route needs. Mount it before the API's other routes.
 */
export function studioAuthRoutes({
  auth,
  rateLimits,
  clock,
}: {
  readonly auth: StudioAuth;
  readonly rateLimits: RateLimits;
  readonly clock: Clock;
}) {
  const limited =
    (name: string, limit: RequestLimit): MiddlewareHandler<StudioEnv> =>
    async (c, next) => {
      const now = clock.now();
      const { taken, windowEnds } = await rateLimits.take(
        `studio:${name}:${c.env.studioIp}`,
        limit,
        now,
        1,
      );
      if (taken) return next();
      const seconds = Math.max(1, Math.ceil((windowEnds.getTime() - now.getTime()) / 1000));
      c.header('retry-after', String(seconds));
      return c.json({ code: 'TOO_MANY_REQUESTS' }, 429);
    };

  const cookie = (expiresAt: Date) => ({
    httpOnly: true,
    secure: true,
    sameSite: 'Strict' as const,
    path: '/',
    expires: expiresAt,
  });

  return new Hono<StudioEnv>()
    .use('/*', limited('api', STUDIO_API_LIMIT))
    .use('/*', async (c, next) => {
      if (READS.has(c.req.method) || c.req.header(STUDIO_WRITE_HEADER) !== undefined) return next();
      return c.json({ code: 'FORBIDDEN' }, 403);
    })
    .on(
      SESSION_ROUTES.signIn.method,
      SESSION_ROUTES.signIn.path,
      limited('sign-in', STUDIO_SIGN_IN_LIMIT),
      // The one body anyone may send: read only while it is small.
      bodyLimit({ maxSize: SIGN_IN_BYTES, onError: (c) => c.json({ code: 'TOO_LARGE' }, 413) }),
      async (c) => {
        const body = SESSION_ROUTES.signIn.body.safeParse(
          await c.req.json().catch(() => undefined),
        );
        if (!body.success) return c.json({ code: 'BAD_REQUEST' }, 400);
        const result = await auth.signIn(body.data.password, c.env.studioIp);
        if (!result.ok) {
          if (result.reason === 'wrong-password') return c.json({ code: 'WRONG_PASSWORD' }, 401);
          const seconds = Math.ceil((result.until.getTime() - clock.now().getTime()) / 1000);
          c.header('retry-after', String(Math.max(1, seconds)));
          return c.json({ code: 'LOCKED' }, 429);
        }
        setCookie(c, STUDIO_SESSION_COOKIE, result.token, cookie(result.expiresAt));
        return c.json({ expiresAt: result.expiresAt.toISOString() } satisfies StudioSession);
      },
    )
    .use('/*', async (c, next) => {
      const token = parse(c.req.header('cookie') ?? '', STUDIO_SESSION_COOKIE)[
        STUDIO_SESSION_COOKIE
      ];
      if (token === undefined || (await auth.session(token)) === undefined) {
        return c.json({ code: 'UNAUTHORIZED' }, 401);
      }
      c.set('studioToken', token);
      return next();
    })
    .on(SESSION_ROUTES.read.method, SESSION_ROUTES.read.path, async (c) => {
      const expiresAt = await auth.session(c.var.studioToken);
      if (expiresAt === undefined) return c.json({ code: 'UNAUTHORIZED' }, 401);
      return c.json({ expiresAt: expiresAt.toISOString() } satisfies StudioSession);
    })
    .delete('/session', async (c) => {
      await auth.signOut(c.var.studioToken);
      deleteCookie(c, STUDIO_SESSION_COOKIE, { path: '/', secure: true });
      return c.body(null, 204);
    });
}

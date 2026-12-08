import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { except } from 'hono/combine';
import { secureHeaders } from 'hono/secure-headers';
import { FREESTYLE_FRAME_CSP, FREESTYLE_FRAME_PATH } from '@slovo/contracts/studio';

import type { Clock, RateLimits } from '@slovo/server-core';

import type { Database } from '../database/database';
import type { StudioAuth } from './auth/studio-auth';
import { studioAuthRoutes, type StudioEnv } from './auth/studio-auth-routes';
import { freestyleRoutes } from './freestyle/freestyle-routes';
import { FREESTYLES } from './freestyle/freestyle-routes-store';
import { generationRoutes } from './generation/generation-routes';
import { GENERATIONS } from './generation/generation-row';
import { createModelSteps, settleCutOffSteps } from './model-step';
import { referenceRoutes } from './generation/references';
import { studioLibraryApi } from './library/library-api';
import { overlayRoutes } from './overlay/overlay-routes';
import { postRoutes } from './post/post-routes';
import { createStudioLimits } from './limits/studio-limits';
import { createRenderPost } from './render/render-post';
import { createRenderQueue } from './render/render-queue';
import { renderCallbackRoute, renderRoutes } from './render/render-routes';
import type { StudioPorts } from './studio-ports';

/** What the studio is built of; given only while its variables are set. */
export interface StudioDependencies {
  /** The host the studio answers on; every other host is the backend's. */
  readonly host: string;
  /** The folder of the built apps/studio (its `dist`); without it no page is served. */
  readonly dist: string | undefined;
  /** The shared password's hash from `STUDIO_PASSWORD_HASH`, until the owner changes it in the admin. */
  readonly passwordHash: string;
  /**
   * `STUDIO_RENDER_SECRET`, set with `ports.renderer`: `studio-render` sends
   * it with every report. Without it no report is taken.
   */
  readonly renderSecret: string | undefined;
  readonly ports: StudioPorts;
  /** The free-style runtime's build (`readRuntimeBuild`): a new one renders free-style videos anew. */
  readonly freestyleRuntime: string;
}

/** Where `studio-render` reports to, under the studio's `/api`. */
const RENDER_CALLBACK_PATH = '/api/render-callback';

const NOT_FOUND = { code: 'NOT_FOUND' } as const;
const ROBOTS = 'User-agent: *\nDisallow: /\n';

/**
 * The studio's page runs its own module scripts and styles only; its video
 * previews and downloads come from its own origin, R2's https addresses or
 * blobs the browser makes (the browser render). Nothing frames it.
 */
const pageHeaders = secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'"],
    imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
    mediaSrc: ["'self'", 'blob:', 'https:'],
    fontSrc: ["'self'", 'data:'],
    connectSrc: ["'self'", 'https:'],
    workerSrc: ["'self'", 'blob:'],
    objectSrc: ["'none'"],
    baseUri: ["'none'"],
    formAction: ["'self'"],
    frameAncestors: ["'none'"],
  },
  xFrameOptions: 'DENY',
});

/**
 * Студія Рупора (spec #2242, ADR 0219) on its own host: the built apps/studio
 * at every path, its API under `/api`, and a `robots.txt` that keeps every
 * crawler out. Every answer says `noindex`. The API's door comes first:
 * every route added after it needs a session. Only `studio-render`'s reports
 * come in before it, behind the shared secret instead.
 */
export function studioApp({
  host,
  dist,
  renderSecret,
  ports,
  database,
  auth,
  rateLimits,
  clock,
  freestyleRuntime,
}: Pick<StudioDependencies, 'host' | 'dist' | 'renderSecret' | 'ports' | 'freestyleRuntime'> & {
  readonly database: Database;
  readonly auth: StudioAuth;
  readonly rateLimits: RateLimits;
  readonly clock: Clock;
}) {
  const index =
    dist !== undefined && existsSync(join(dist, 'index.html'))
      ? readFileSync(join(dist, 'index.html'), 'utf8')
      : undefined;

  const limits = createStudioLimits({ database, clock, messenger: ports.messenger });
  const queue = createRenderQueue({
    database,
    clock,
    ports,
    limits,
    callbackUrl: `https://${host}${RENDER_CALLBACK_PATH}`,
    post: createRenderPost({
      database,
      clock: clock,
      ports,
      limits,
      studioUrl: (path) => `https://${host}${path}`,
    }),
    freestyleRuntime,
  });

  const steps = createModelSteps({
    database,
    clock,
    writer: ports.writer,
    limits,
  });
  // The steps a stopped process cut off are settled before the studio first
  // answers, so before any step of this process begins. Renders need nothing:
  // their state is the database's and every poll times out a server render
  // that stopped reporting.
  let settled: Promise<void> | undefined;
  const settle = () =>
    (settled ??= settleCutOffSteps(database, [GENERATIONS, FREESTYLES]).catch((cause: unknown) => {
      settled = undefined;
      throw cause;
    }));

  const api = new Hono<StudioEnv>().use('/*', async (c, next) => {
    await settle();
    await next();
    c.header('cache-control', 'no-store');
  });
  if (renderSecret !== undefined) api.route('/', renderCallbackRoute(queue, renderSecret));
  // Every route after the door needs a signed-in device.
  api
    .route('/', studioAuthRoutes({ auth, rateLimits, clock }))
    .route('/', generationRoutes({ database, ports, steps, limits }))
    .route('/', referenceRoutes({ database, clock, files: ports.files }))
    .route('/', studioLibraryApi({ database, clock, files: ports.files, renders: queue.renders }))
    .route('/', renderRoutes(queue))
    .route('/', overlayRoutes({ database, clock, files: ports.files, queue }))
    .route('/', freestyleRoutes({ database, clock, ports, queue: queue.renders, steps }))
    .route('/', postRoutes({ database, clock, ports, steps }));

  const app = new Hono<StudioEnv>()
    .use('/*', async (c, next) => {
      await next();
      c.header('x-robots-tag', 'noindex, nofollow');
      // The page is checked on every load, so a deploy reaches the browser; hashed assets stay kept.
      if (c.res.headers.get('content-type')?.startsWith('text/html') === true) {
        c.header('cache-control', 'no-cache');
      }
    })
    .get('/robots.txt', (c) => c.text(ROBOTS))
    .route('/api', api)
    .all('/api/*', (c) => c.json(NOT_FOUND, 404));

  // The free-style Player's sandboxed frame (#2256): no network, framed by the studio alone.
  app.use(FREESTYLE_FRAME_PATH, async (c, next) => {
    await next();
    c.header('content-security-policy', FREESTYLE_FRAME_CSP);
    c.header('x-frame-options', 'SAMEORIGIN');
    c.header('x-content-type-options', 'nosniff');
    c.header('referrer-policy', 'no-referrer');
  });
  // That frame has an opaque origin: its module scripts and fonts load as CORS requests.
  app.use('/assets/*', async (c, next) => {
    await next();
    c.header('access-control-allow-origin', '*');
  });
  app.use('/*', except(FREESTYLE_FRAME_PATH, pageHeaders));
  if (dist !== undefined) app.use('/*', serveStatic({ root: dist }));
  app.get('/*', (c) => (index === undefined ? c.json(NOT_FOUND, 404) : c.html(index)));
  app.notFound((c) => c.json(NOT_FOUND, 404));
  return app;
}

import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';

import { adminApp, privateApiHeaders } from './admin/admin-app';
import { INTERNAL_FAILURE, onUnexpectedFailure } from './api';
import { createAppApi } from './app-api';
import { useClientIp } from './app-client-ip';
import {
  routeAppSiteAssociation,
  routeAssetLinks,
  routeCollectionLinkPages,
} from './app-collection-link-pages';
import type { AppDependencies } from './app-dependencies';
import type { AppEnv, AppVariables } from './app-env';
import { routeHealth } from './app-health';
import { useRequestLog } from './app-request-log';
import { studioApp } from './studio/studio-app';

export type { AppDependencies } from './app-dependencies';

/**
 * The largest request body the API reads; it refuses a larger one before
 * parsing it. The addresses below have a lower limit of their own.
 */
const MAX_BODY_BYTES = 8 * 1024 * 1024;

/** The largest request body of an address whose largest request is known, with room over it. */
const MAX_BODY_BYTES_OF = {
  /**
   * A push of 500 changes, each a key of 200 characters and a value of 8 KB
   * of JSON (ADR 0041): 4.7 MB at most, when every character of its keys
   * takes six bytes of JSON (`\u0001`).
   */
  '/v1/editions/:editionId/records/*': 5 * 1024 * 1024,
  /** A Round of eight options of 1 000 characters: 56 KB when each takes six bytes. */
  '/v1/reports/*': 64 * 1024,
  /** 200 Entry ids of 64 characters and a name: 14 KB. */
  '/v1/collection-links/*': 64 * 1024,
} as const;

/** Refuses a request whose body is over `maxSize` bytes. */
const limitBody = (maxSize: number) =>
  bodyLimit({ maxSize, onError: (c) => c.json({ code: 'PAYLOAD_TOO_LARGE' }, 413) });

/**
 * The composition root: builds the whole backend from the dependencies it is
 * given. `main.ts` gives the real ones; a test gives its own. Each group of
 * rules lives in its own `app-*` part; this function only wires them, in the
 * order the requests meet them.
 */
export function createApp(dependencies: AppDependencies) {
  const {
    database,
    clock,
    logger,
    app: appConfig,
    editions,
    reporter,
    timings,
    trustedProxyHops,
    edgeSecret,
    androidCertFingerprints,
    adminDist,
    studio,
  } = dependencies;
  const { api, admin, collectionLinks, contentStore, rateLimits, studioAuth } =
    createAppApi(dependencies);

  const app = new Hono<AppEnv>();

  useRequestLog(app, { clock, logger, timings });
  useClientIp(app, { trustedProxyHops, edgeSecret });

  // Студія Рупора answers every request to its own host (ADR 0219).
  if (studio !== undefined && studioAuth !== undefined) {
    const studioRoutes = studioApp({ ...studio, database, auth: studioAuth, rateLimits, clock });
    app.use(async (c, next) => {
      if (new URL(c.req.url).hostname !== studio.host) return next();
      return studioRoutes.fetch(c.req.raw, { ...c.env, studioIp: c.var.ip });
    });
  }

  routeHealth(app, database);
  routeAppSiteAssociation(app, appConfig, editions);
  routeAssetLinks(app, appConfig, androidCertFingerprints);

  // A body too large to be a request of the API is refused before it is
  // parsed and before any Session is checked: at once when its Content-Length
  // says so, else once it has come past the limit.
  for (const [path, maxSize] of Object.entries(MAX_BODY_BYTES_OF)) {
    app.use(path, limitBody(maxSize));
  }
  app.use('/v1/*', limitBody(MAX_BODY_BYTES));

  /** The API's answer to the request, with what the backend knows of the request it came in. */
  const handleApi = (request: Request, { logger, requestId, ip }: AppVariables) =>
    api.handle(request, {
      context: { logger, requestId, reporter, headers: request.headers, ip },
    });

  for (const path of ['/v1/admin/*', '/v1/account/*', '/v1/editions/:editionId/records']) {
    app.use(path, ...privateApiHeaders);
  }

  // A HEAD of the snapshot is its GET with no body: the API's handler knows no HEAD.
  app.get('/v1/editions/:editionId/content/snapshot', async (c, next) => {
    if (c.req.raw.method !== 'HEAD') return next();
    const { matched, response } = await handleApi(new Request(c.req.raw, { method: 'GET' }), c.var);
    return matched ? c.newResponse(response.body, response) : next();
  });

  // The API contract at `/v1`, its description at `/docs`.
  for (const path of ['/v1/*', '/docs', '/docs/*']) {
    app.use(path, async (c, next) => {
      const { matched, response } = await handleApi(c.req.raw, c.var);
      if (matched) return c.newResponse(response.body, response);
      return next();
    });
  }

  routeCollectionLinkPages(app, { appConfig, editions, collectionLinks, contentStore, handleApi });

  // The owner admin app (ADR 0088), off (404) while no Власник exists.
  if (adminDist !== undefined) {
    app.route('/admin', adminApp({ dist: adminDist, isOn: () => admin.isOn() }));
  }

  // An address the backend doesn't serve, under `/v1` too.
  app.notFound((c) => c.json({ code: 'NOT_FOUND' }, 404));

  // The one global handler of what the API's own handler doesn't catch.
  app.onError((error, c) => {
    onUnexpectedFailure({ logger: c.var.logger, requestId: c.var.requestId, reporter }, error);
    return c.json(INTERNAL_FAILURE, 500);
  });

  return app;
}

export type App = ReturnType<typeof createApp>;

import { CollectionLinkIdSchema, googlePlayAddress, type AppConfig } from '@slovo/contracts';
import type { Edition } from '@slovo/server-core';
import type { Hono } from 'hono';

import type { AppApi } from './app-api';
import type { AppEnv, AppVariables } from './app-env';
import {
  APP_SITE_ASSOCIATION_PATH,
  appSiteAssociation,
} from './collection-links/app-site-association';
import { ASSET_LINKS_PATH, assetLinks } from './collection-links/asset-links';
import { collectionPage, unavailablePage } from './collection-links/collection-page';

/** What the Collection Link pages are built from. */
export interface CollectionLinkPagesDependencies {
  readonly appConfig: AppConfig;
  readonly editions: readonly Edition[];
  readonly collectionLinks: AppApi['collectionLinks'];
  readonly contentStore: AppApi['contentStore'];
  /** The API's answer to a request, with what the backend knows of the request it came in. */
  readonly handleApi: (
    request: Request,
    variables: AppVariables,
  ) => ReturnType<AppApi['api']['handle']>;
}

/**
 * The file that lets the app open its Collection Links.
 * While the app has no Team ID there is none, so the path is not found.
 */
export function routeAppSiteAssociation(
  app: Hono<AppEnv>,
  appConfig: AppConfig,
  editions: readonly Edition[],
) {
  const association = appSiteAssociation(
    appConfig,
    editions.map(({ config }) => config.id),
  );
  if (association !== undefined) {
    app.get(APP_SITE_ASSOCIATION_PATH, (c) => c.json(association));
  }
}

/**
 * The file that lets the Android app open its Collection Links.
 * While no signing certificate is named there is none, so the path is not found.
 */
export function routeAssetLinks(
  app: Hono<AppEnv>,
  appConfig: AppConfig,
  fingerprints: readonly string[],
) {
  const links = assetLinks(appConfig, fingerprints);
  if (links !== undefined) {
    app.get(ASSET_LINKS_PATH, (c) => c.json(links));
  }
}

/**
 * A Collection Link as its URL names it, under its Edition's path (ADR 0065): a browser gets its web page; any other client the API's
 * answer for the link. Like the API's read, it is not limited. The page
 * speaks the language of the Edition the path names; a link of another
 * Edition is unavailable there.
 */
export function routeCollectionLinkPages(
  app: Hono<AppEnv>,
  {
    appConfig,
    editions,
    collectionLinks,
    contentStore,
    handleApi,
  }: CollectionLinkPagesDependencies,
) {
  // The font files of the Edition its Collection Link pages wear, next to the
  // pages, under the path the site hands to the backend.
  app.get('/:edition/c/fonts/:file', (c) => {
    const edition = editions.find(({ config }) => config.id === c.req.param('edition'));
    const font = edition?.fonts.get(c.req.param('file'));
    if (font === undefined) return c.notFound();
    return c.body(new Uint8Array(font), 200, {
      'content-type': 'font/ttf',
      'cache-control': 'public, max-age=604800',
    });
  });

  app.get('/:edition/c/:id', async (c) => {
    const id = c.req.param('id');
    const edition = editions.find(({ config }) => config.id === c.req.param('edition'));
    if (edition === undefined) return c.notFound();
    const wellFormed = CollectionLinkIdSchema.safeParse(id).success;
    const found = wellFormed ? await collectionLinks.read(id) : undefined;
    const here = found?.ok === true && found.link.edition === edition.config.id;
    if (!(c.req.header('accept') ?? '').includes('text/html')) {
      if (found?.ok === true && !here) return c.notFound();
      const url = new URL(`/v1/collection-links/${encodeURIComponent(id)}`, c.req.url);
      const { response } = await handleApi(new Request(url, c.req.raw), c.var);
      return response === undefined ? c.notFound() : c.newResponse(response.body, response);
    }
    if (!wellFormed) return c.html(unavailablePage(edition), 400);
    if (found?.ok !== true || !here) return c.html(unavailablePage(edition), 404);
    const entries = await contentStore.entries(found.link.edition, found.link.entryIds);
    // An Android visitor is offered the app's Google Play page once the app is there.
    const android = /\bAndroid\b/.test(c.req.header('user-agent') ?? '');
    const googlePlay =
      android && appConfig.onGooglePlay ? googlePlayAddress(appConfig.bundleId) : undefined;
    // The page differs by User-Agent, so a cache must not serve one visitor's to another.
    c.header('vary', 'User-Agent');
    return c.html(collectionPage(edition, appConfig.scheme, id, found.link, entries, googlePlay));
  });
}

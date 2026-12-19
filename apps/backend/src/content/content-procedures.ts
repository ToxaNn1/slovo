import { createHash } from 'node:crypto';

import { implement } from '@orpc/server';
import { apiContract, PATCH_FORMAT, type Patch } from '@slovo/contracts/api';
import {
  countRequest,
  type Clock,
  type EditionRegistry,
  type RateLimits,
  type RequestLimit,
} from '@slovo/server-core';

import { namesEtag } from '../etag';
import { retryAfter } from '../retry-after';
import type { ContentStore } from './content-store';

/**
 * The CDN keeps a Patch for a minute, keyed by its URL (the Edition and the
 * device's content version), so most devices never reach the database; the
 * device revalidates it by its ETag each time. An edit reaches every device
 * within that minute, with no purge (ADR 0099).
 */
const PATCH_CACHE_CONTROL = 'public, max-age=0, s-maxage=60';

/** A short digest of the lists of Categories a Patch carries, for its ETag. */
function categoriesDigest({
  categories,
  correctionCategories,
}: Pick<Patch, 'categories' | 'correctionCategories'>): string {
  return createHash('sha256')
    .update(JSON.stringify({ categories, correctionCategories }))
    .digest('hex')
    .slice(0, 12);
}

/**
 * The snapshot is cached as a Patch is: the CDN keeps it for a minute, and
 * the backend keeps the last one read of each Edition in memory per content
 * version (`createSnapshotRead`).
 */
const SNAPSHOT_CACHE_CONTROL = PATCH_CACHE_CONTROL;

/**
 * The snapshots one IP address may read in an hour: the site's build, the
 * pack's build in CI and the content tools each read one per run, far under
 * it, while a loop of reads of every content table stops here.
 */
const SNAPSHOT_LIMIT: RequestLimit = { requests: 60, windowSeconds: 60 * 60 };

/** What a request brings to the content procedures. */
interface ContentContext {
  /** The IP address of the request's connection, which the snapshot's limit counts. */
  readonly ip: string;
  /** The headers the answer gets (oRPC's `ResponseHeadersPlugin`). */
  readonly resHeaders?: Headers;
}

/** The content procedures of the contract, over the Editions and the content tables. */
export function contentProcedures(
  editions: EditionRegistry,
  contentStore: ContentStore,
  /** The URL root of the Media Store the snapshot and the Patch name (ADR 0099). */
  mediaBase: string,
  { rateLimits, clock }: { rateLimits: RateLimits; clock: Clock },
) {
  const content = implement(apiContract.content).$context<ContentContext>();
  return content.router({
    snapshot: content.snapshot.handler(async ({ input, context, errors }) => {
      const refused = await countRequest(
        rateLimits,
        `contentSnapshot:${context.ip}`,
        SNAPSHOT_LIMIT,
        clock.now(),
      );
      if (refused !== undefined) {
        retryAfter(context, refused);
        throw errors.TOO_MANY_REQUESTS();
      }
      const snapshot = await contentStore.snapshot(input.editionId);
      if (snapshot === undefined) throw errors.NOT_FOUND();
      context.resHeaders?.set('cache-control', SNAPSHOT_CACHE_CONTROL);
      return { ...snapshot, mediaBase };
    }),

    patch: content.patch.handler(async ({ input, errors }) => {
      const { editionId } = input.params;
      const { since, patchFormat } = input.query;
      // `patchFormat` is the highest format the app reads. The backend writes
      // one format: an app that reads only lower ones keeps its content, an
      // app that reads a higher one gets this format.
      if (patchFormat < PATCH_FORMAT) {
        return {
          status: 200 as const,
          headers: {
            etag: `"unsupported.p${String(PATCH_FORMAT)}"`,
            'cache-control': PATCH_CACHE_CONTROL,
          },
          body: { status: 'unsupported-format' as const, patchFormat: PATCH_FORMAT },
        };
      }
      const read = await contentStore.patch(editionId, since);
      if (!read.ok) throw errors.NOT_FOUND();
      const { patch } = read;
      // The answer to any version the device holds brings it to this one, so
      // the ETag names the content version reached, the format and the lists
      // of Categories: a change to them reaches a device at the current
      // content version too (#2685).
      const etag = `"${editionId}.${String(patch.contentVersion)}.p${String(PATCH_FORMAT)}.c${categoriesDigest(patch)}"`;
      const headers = { etag, 'cache-control': PATCH_CACHE_CONTROL };
      if (namesEtag(input.headers?.['if-none-match'], etag)) {
        return { status: 304 as const, headers };
      }
      return {
        status: 200 as const,
        headers,
        body: {
          status: 'patch' as const,
          patch: { ...patch, mediaBase, patchFormat: PATCH_FORMAT },
        },
      };
    }),

    // Content reaches the app as Patches; no whole pack is published any
    // more, and /v1 keeps both procedures for apps in the field (ADR 0031, 0090).
    latest: content.latest.handler(async ({ input, errors }) => {
      if (!(await editions.serving(input.editionId, 'contentUpdates')).ok) throw errors.NOT_FOUND();
      return { pack: null };
    }),

    download: content.download.handler(({ errors }) => {
      throw errors.NOT_FOUND();
    }),
  });
}

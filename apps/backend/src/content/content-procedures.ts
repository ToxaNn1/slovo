import { createHash } from 'node:crypto';

import { implement } from '@orpc/server';
import { apiContract, PATCH_FORMAT, type Patch } from '@slovo/contracts/api';
import type { Clock, EditionRegistry, RateLimits, TooManyRequests } from '@slovo/server-core';

import { namesEtag } from '../etag';
import { retryAfter } from '../retry-after';
import type { ContentStore } from './content-store';
import {
  PATCH_CACHE_CONTROL,
  SNAPSHOT_CACHE_CONTROL,
  takeLargePatchRead,
  takePatchRead,
  takeSnapshotRead,
} from './snapshot-limit';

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

/** What a request brings to the content procedures. */
interface ContentContext {
  /** The IP address of the request's connection, which the limits of the snapshot and the Patches count. */
  readonly ip: string;
  /** The headers the answer gets (oRPC's `ResponseHeadersPlugin`). */
  readonly resHeaders?: Headers;
}

/** Heads a refusal of a Patch: when to try again, and that the CDN keeps it for nobody else. */
function refusedPatch(context: ContentContext, refused: TooManyRequests): void {
  retryAfter(context, refused);
  context.resHeaders?.set('cache-control', 'no-store');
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
      const refused = await takeSnapshotRead({ rateLimits, clock }, context.ip);
      if (refused !== undefined) {
        retryAfter(context, refused);
        throw errors.TOO_MANY_REQUESTS();
      }
      const snapshot = await contentStore.snapshot(input.editionId);
      if (snapshot === undefined) throw errors.NOT_FOUND();
      context.resHeaders?.set('cache-control', SNAPSHOT_CACHE_CONTROL);
      return { ...snapshot, mediaBase };
    }),

    patch: content.patch.handler(async ({ input, context, errors }) => {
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
      const refused = await takePatchRead({ rateLimits, clock }, context.ip);
      if (refused !== undefined) {
        refusedPatch(context, refused);
        throw errors.TOO_MANY_REQUESTS();
      }
      const found = await contentStore.patch(editionId, since);
      if (!found.ok) throw errors.NOT_FOUND();
      // The answer to any version the device holds brings it to this one, so
      // the ETag names the content version reached, the format and the lists
      // of Categories: a change to them reaches a device at the current
      // content version too (#2685).
      const headersOf = (
        reached: Pick<Patch, 'contentVersion' | 'categories' | 'correctionCategories'>,
      ) => ({
        etag: `"${editionId}.${String(reached.contentVersion)}.p${String(PATCH_FORMAT)}.c${categoriesDigest(reached)}"`,
        'cache-control': PATCH_CACHE_CONTROL,
      });
      const headers = headersOf(found);
      if (namesEtag(input.headers?.['if-none-match'], headers.etag)) {
        return { status: 304 as const, headers };
      }
      if (await found.isLarge()) {
        const refusedLarge = await takeLargePatchRead({ rateLimits, clock }, context.ip);
        if (refusedLarge !== undefined) {
          refusedPatch(context, refusedLarge);
          throw errors.TOO_MANY_REQUESTS();
        }
      }
      const patch = await found.read();
      if (patch === undefined) throw errors.NOT_FOUND();
      return {
        status: 200 as const,
        // A write since the version was read is in the Patch, so its ETag is the Patch's own.
        headers: headersOf(patch),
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

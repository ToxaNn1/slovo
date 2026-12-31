import { implement } from '@orpc/server';
import { apiContract, PATCH_FORMAT } from '@slovo/contracts/api';
import type { Clock, EditionRegistry, RateLimits, TooManyRequests } from '@slovo/server-core';

import type { Logger } from 'pino';

import { namesEtag } from '../etag';
import { retryAfter } from '../retry-after';
import { atMost } from './at-most';
import type { ContentStore } from './content-store';
import { createPatchBodies } from './patch-bodies';
import { patchEtag } from './patch-etag';
import { ReadyAnswer } from './ready-bytes';
import { createSnapshotBodies } from './snapshot-bodies';
import {
  PATCH_CACHE_CONTROL,
  SNAPSHOT_CACHE_CONTROL,
  takeLargePatchRead,
  takePatchRead,
  takeSnapshotRead,
} from './snapshot-limit';

/** What a request brings to the content procedures. */
interface ContentContext {
  /** The IP address of the request's connection, which the limits of the snapshot and the Patches count. */
  readonly ip: string;
  /** The request's headers, which name the encodings it accepts and the snapshot it holds. */
  readonly headers: Headers;
  readonly logger: Logger;
  /** The headers the answer gets (oRPC's `ResponseHeadersPlugin`). */
  readonly resHeaders?: Headers;
}

/**
 * How many snapshots and large Patches are serialized or compressed at once:
 * each holds the whole content in memory and takes a second or two.
 */
const BUILDS_AT_ONCE = 2;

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
  const inTurn = atMost(BUILDS_AT_ONCE);
  const snapshots = createSnapshotBodies(contentStore, mediaBase, inTurn);
  const patches = createPatchBodies(mediaBase, inTurn);
  const content = implement(apiContract.content).$context<ContentContext>();
  return content.router({
    /**
     * The snapshot from its built bytes, whatever the request looks like (ADR
     * 0090). Each read, a 304 too, takes one of the IP address's reads of the
     * hour: a 304 still reads the content version, and the readers the limit
     * is sized for (a build, a tool run) read once per run, so counting it
     * keeps a loop of revalidations under the same bound as a loop of reads.
     */
    snapshot: content.snapshot.handler(async ({ input, context, errors }) => {
      // The limit comes first, so a reader over it builds nothing (bug hunt 25.12, finding 8).
      const refused = await takeSnapshotRead({ rateLimits, clock }, context.ip);
      if (refused !== undefined) {
        retryAfter(context, refused);
        throw errors.TOO_MANY_REQUESTS();
      }
      const snapshot = await snapshots.built(input.editionId, context.logger);
      if (snapshot === undefined) throw errors.NOT_FOUND();
      const headers = {
        etag: `W/${snapshot.etag}`,
        'cache-control': SNAPSHOT_CACHE_CONTROL,
        vary: 'Accept-Encoding',
      };
      if (namesEtag(context.headers.get('if-none-match') ?? undefined, snapshot.etag)) {
        throw new ReadyAnswer(304, headers);
      }
      const { headers: ofBody, body } = await snapshots.bodyFor(
        snapshot,
        context.headers.get('accept-encoding'),
      );
      throw new ReadyAnswer(
        200,
        { ...headers, 'content-type': 'application/json', ...ofBody },
        body,
      );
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
      const headersWith = (etag: string) => ({ etag, 'cache-control': PATCH_CACHE_CONTROL });
      const etag = patchEtag({ editionId, ...found });
      if (namesEtag(input.headers?.['if-none-match'], etag)) {
        return { status: 304 as const, headers: headersWith(etag) };
      }
      if (patches.has(since, etag) || (await found.isLarge())) {
        const refusedLarge = await takeLargePatchRead({ rateLimits, clock }, context.ip);
        if (refusedLarge !== undefined) {
          refusedPatch(context, refusedLarge);
          throw errors.TOO_MANY_REQUESTS();
        }
        const built = await patches.built(since, etag, found.read, context.logger);
        if (built === undefined) throw errors.NOT_FOUND();
        const { headers: ofBody, body } = patches.bodyFor(
          built,
          context.headers.get('accept-encoding'),
        );
        throw new ReadyAnswer(
          200,
          {
            ...headersWith(built.etag),
            vary: 'Accept-Encoding',
            'content-type': 'application/json',
            ...ofBody,
          },
          body,
        );
      }
      const patch = await found.read();
      if (patch === undefined) throw errors.NOT_FOUND();
      return {
        status: 200 as const,
        // A write since the version was read is in the Patch, so its ETag is the Patch's own.
        headers: headersWith(patchEtag(patch)),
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

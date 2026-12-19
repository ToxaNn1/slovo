import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

import { ORPCError } from '@orpc/server';
import { ContentSnapshotSchema } from '@slovo/contracts/api';
import { countRequest, type Clock, type RateLimits, type RequestLimit } from '@slovo/server-core';
import type { Hono } from 'hono';

import type { AppEnv } from '../app-env';
import { namesEtag } from '../etag';
import type { ContentStore } from './content-store';

const compressBrotli = promisify(brotliCompress);
const compressGzip = promisify(gzip);

/** Bytes a response body takes as they are, with no copy. */
type Bytes = Uint8Array<ArrayBuffer>;

/** The buffer's bytes as a response body, over the same memory. */
function ownBytes(buffer: Buffer): Bytes {
  const { buffer: memory, byteOffset, byteLength } = buffer;
  if (!(memory instanceof ArrayBuffer)) throw new Error('a snapshot buffer on shared memory');
  return new Uint8Array(memory, byteOffset, byteLength);
}

/** The encodings the snapshot is served in, best first. */
const ENCODINGS = ['br', 'gzip'] as const;
type Encoding = (typeof ENCODINGS)[number];

/**
 * Brotli quality 5 and gzip level 6 compress a 37 MB snapshot to about a
 * tenth in about a second each, once per content version; quality 11 would
 * take a minute for a few per cent more.
 */
const ENCODE: Record<Encoding, (json: Bytes) => Promise<Bytes>> = {
  br: async (json) =>
    ownBytes(
      await compressBrotli(json, {
        params: {
          [constants.BROTLI_PARAM_QUALITY]: 5,
          [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
          [constants.BROTLI_PARAM_SIZE_HINT]: json.length,
        },
      }),
    ),
  gzip: async (json) => ownBytes(await compressGzip(json, { level: 6 })),
};

/**
 * Every reader revalidates: an unchanged version costs it a 304, and a write
 * reaches it on its next request, with no CDN copy to wait out.
 */
const SNAPSHOT_CACHE_CONTROL = 'no-cache';

/**
 * The snapshots one IP address may read in an hour: the site's build, the
 * pack's build in CI and the content tools each read one per run, far under
 * it, while a loop of reads of every content table stops here. The route and
 * the API's handler count against the same key, each request once.
 */
export const SNAPSHOT_LIMIT: RequestLimit = { requests: 60, windowSeconds: 60 * 60 };

/** The key of the snapshot's limit for an IP address. */
export function snapshotLimitKey(ip: string): string {
  return `contentSnapshot:${ip}`;
}

/** The snapshot of one content version as the bytes it is served in. */
interface BuiltSnapshot {
  readonly contentVersion: number;
  /** The weak ETag's opaque part, quoted; one for every encoding of the same JSON. */
  readonly etag: string;
  readonly json: Bytes;
  /** Each encoding is made on its first request and kept with the version. */
  readonly encoded: Map<Encoding, Promise<Bytes>>;
}

/** The encoding of the response by the request's Accept-Encoding: the best one with a q above 0, or none. */
export function encodingFor(acceptEncoding: string | undefined): Encoding | undefined {
  if (acceptEncoding === undefined) return undefined;
  const weights = new Map<string, number>();
  for (const part of acceptEncoding.split(',')) {
    const [name = '', ...params] = part.split(';').map((piece) => piece.trim().toLowerCase());
    const q = params.find((param) => param.startsWith('q='));
    weights.set(name, q === undefined ? 1 : Number(q.slice(2)) || 0);
  }
  return ENCODINGS.find((encoding) => (weights.get(encoding) ?? weights.get('*') ?? 0) > 0);
}

/**
 * The content snapshot as built bytes (review 18.12): the JSON of a content
 * version is serialized, hashed and compressed once and served until the
 * version moves. Every write of content or media raises the version in its
 * transaction (ADR 0090, 0099), and each request reads the version, so no
 * reader gets a version older than the last write.
 */
export function createSnapshotBodies(contentStore: ContentStore, mediaBase: string) {
  const kept = new Map<string, BuiltSnapshot>();

  /** The built snapshot of the Edition's current content version and whether this request built it; none while there is no snapshot. */
  async function built(editionId: string) {
    const snapshot = await contentStore.snapshot(editionId);
    if (snapshot === undefined) return undefined;
    const last = kept.get(editionId);
    if (last?.contentVersion === snapshot.contentVersion) return { snapshot: last, fresh: false };
    // The contract's output schema, as the API's handler applies it.
    const body = ContentSnapshotSchema.parse({ ...snapshot, mediaBase });
    const json = ownBytes(Buffer.from(JSON.stringify(body), 'utf8'));
    const hash = createHash('sha256').update(json).digest('base64url').slice(0, 16);
    const next: BuiltSnapshot = {
      contentVersion: snapshot.contentVersion,
      etag: `"${editionId}.${String(snapshot.contentVersion)}.${hash}"`,
      json,
      encoded: new Map(),
    };
    kept.set(editionId, next);
    return { snapshot: next, fresh: true };
  }

  /** The bytes of the built snapshot in the encoding, made once. */
  function bytesIn(snapshot: BuiltSnapshot, encoding: Encoding | undefined): Promise<Bytes> {
    if (encoding === undefined) return Promise.resolve(snapshot.json);
    let bytes = snapshot.encoded.get(encoding);
    if (bytes === undefined) {
      bytes = ENCODE[encoding](snapshot.json);
      // A failed encoding is made again on the next request.
      bytes.catch(() => snapshot.encoded.delete(encoding));
      snapshot.encoded.set(encoding, bytes);
    }
    return bytes;
  }

  return { built, bytesIn };
}

/**
 * `GET /v1/editions/{editionId}/content/snapshot` from the built bytes, with
 * the contract's path and body (ADR 0090). Whatever this route doesn't serve
 * itself (an Edition with no snapshot, a request with a query) goes on to the
 * API's handler, which answers it by the contract.
 */
export function routeContentSnapshot(
  app: Hono<AppEnv>,
  bodies: ReturnType<typeof createSnapshotBodies>,
  { rateLimits, clock }: { rateLimits: RateLimits; clock: Clock },
) {
  app.get('/v1/editions/:editionId/content/snapshot', async (c, next) => {
    if (new URL(c.req.url).search !== '') return next();
    const editionId = c.req.param('editionId');
    const found = await bodies.built(editionId);
    if (found === undefined) return next();
    const refused = await countRequest(
      rateLimits,
      snapshotLimitKey(c.var.ip),
      SNAPSHOT_LIMIT,
      clock.now(),
    );
    if (refused !== undefined) {
      // The contract's body of the error, as the API's handler answers it.
      const error = new ORPCError('TOO_MANY_REQUESTS', {
        defined: true,
        status: 429,
        message: 'Too many requests',
      });
      return c.json(error.toJSON(), 429, {
        'retry-after': String(refused.retryAfterSeconds),
      });
    }
    const { snapshot, fresh } = found;
    const encoding = encodingFor(c.req.header('accept-encoding'));
    const headers: Record<string, string> = {
      etag: `W/${snapshot.etag}`,
      'cache-control': SNAPSHOT_CACHE_CONTROL,
      vary: 'Accept-Encoding',
    };
    if (namesEtag(c.req.header('if-none-match'), snapshot.etag)) {
      return c.body(null, 304, headers);
    }
    const started = performance.now();
    const bytes = await bodies.bytesIn(snapshot, encoding);
    if (fresh) {
      c.var.logger.info(
        {
          editionId,
          contentVersion: snapshot.contentVersion,
          jsonBytes: snapshot.json.length,
          encodeMs: Math.round(performance.now() - started),
        },
        'content snapshot built',
      );
    }
    return c.body(bytes, 200, {
      ...headers,
      'content-type': 'application/json',
      'content-length': String(bytes.length),
      ...(encoding === undefined ? {} : { 'content-encoding': encoding }),
    });
  });
}

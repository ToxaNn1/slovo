import { createHash } from 'node:crypto';

import { ContentSnapshotSchema } from '@slovo/contracts/api';
import type { Logger } from 'pino';

import type { InTurn } from './at-most';
import type { ContentStore } from './content-store';
import { ENCODE, encodingFor, ownBytes, streamOf, type Bytes, type Encoding } from './ready-bytes';

/** The snapshot of one content version as the bytes it is served in. */
interface BuiltSnapshot {
  /** The weak ETag's opaque part, quoted; one for every encoding of the same JSON. */
  readonly etag: string;
  readonly json: Bytes;
  /** Each encoding is made on its first request and kept with the version. */
  readonly encoded: Map<Encoding, Promise<Bytes>>;
}

/**
 * The content snapshot as built bytes (review 18.12): the JSON of a content
 * version is serialized, hashed and compressed once and served until the
 * version moves. Every write of content or media raises the version in its
 * transaction (ADR 0090, 0099), and each request reads the version, so no
 * reader gets a version older than the last write.
 */
export function createSnapshotBodies(
  contentStore: Pick<ContentStore, 'snapshot'>,
  mediaBase: string,
  inTurn: InTurn,
) {
  /** The snapshot of each Edition's last version, built or being built, which the requests of the version share. */
  const kept = new Map<string, { contentVersion: number; built: Promise<BuiltSnapshot> }>();

  /** The built snapshot of the Edition's current content version; none while there is no snapshot. */
  async function built(editionId: string, logger: Logger): Promise<BuiltSnapshot | undefined> {
    const snapshot = await contentStore.snapshot(editionId);
    if (snapshot === undefined) return undefined;
    const { contentVersion } = snapshot;
    const last = kept.get(editionId);
    if (last?.contentVersion === contentVersion) return last.built;
    const next = {
      contentVersion,
      built: inTurn(() => {
        const started = performance.now();
        // The contract's output schema, as the API's handler applies it.
        const body = ContentSnapshotSchema.parse({ ...snapshot, mediaBase });
        const json = ownBytes(Buffer.from(JSON.stringify(body), 'utf8'));
        const hash = createHash('sha256').update(json).digest('base64url').slice(0, 16);
        logger.info(
          {
            editionId,
            contentVersion,
            jsonBytes: json.length,
            buildMs: Math.round(performance.now() - started),
          },
          'content snapshot built',
        );
        return Promise.resolve({
          etag: `"${editionId}.${String(contentVersion)}.${hash}"`,
          json,
          encoded: new Map(),
        });
      }),
    };
    kept.set(editionId, next);
    // A failed build is made again on the next request.
    next.built.catch(() => {
      if (kept.get(editionId) === next) kept.delete(editionId);
    });
    return next.built;
  }

  /** The body of the built snapshot in the best encoding the request accepts, and its headers. */
  async function bodyFor({ json, encoded }: BuiltSnapshot, acceptEncoding: string | null) {
    const encoding = encodingFor(acceptEncoding, ['br', 'gzip']);
    if (encoding === undefined) {
      return { headers: { 'content-length': String(json.length) }, body: streamOf(json) };
    }
    let making = encoded.get(encoding);
    if (making === undefined) {
      making = inTurn(() => ENCODE[encoding](json));
      // A failed encoding is made again on the next request.
      making.catch(() => encoded.delete(encoding));
      encoded.set(encoding, making);
    }
    const bytes = await making;
    return {
      headers: { 'content-encoding': encoding, 'content-length': String(bytes.length) },
      body: streamOf(bytes),
    };
  }

  return { built, bodyFor };
}

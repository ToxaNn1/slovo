import type { Logger } from 'pino';
import { PATCH_FORMAT, PatchSchema } from '@slovo/contracts/api';

import type { InTurn } from './at-most';
import type { PatchRecords } from './content-store-patch';
import { patchEtag } from './patch-etag';
import { ENCODE, encodingFor, ownBytes, streamOf, type Bytes } from './ready-bytes';

/** A large Patch as the bytes it is served in. */
interface BuiltPatch {
  readonly etag: string;
  /** The JSON compressed, a tenth of its size; the JSON itself is not kept. */
  readonly gzip: Bytes;
  readonly jsonLength: number;
}

/**
 * How many large Patches are kept, each about 4 MB: the devices far behind
 * hold the content versions of the installed packs, a few at a time.
 */
const KEPT_PATCHES = 8;

/**
 * The large Patches as built bytes: one is read, checked against the
 * contract, serialized and compressed once for the content version the device
 * holds and the ETag it brings it to, and served until others take its place.
 * The Patch format an app reads is no part of it: the backend writes one.
 */
export function createPatchBodies(mediaBase: string, inTurn: InTurn) {
  /** The last used last. */
  const kept = new Map<string, BuiltPatch>();
  const building = new Map<string, Promise<BuiltPatch | undefined>>();
  const keyOf = (since: number, etag: string) => `${String(since)} ${etag}`;

  function keep(key: string, patch: BuiltPatch): void {
    kept.delete(key);
    kept.set(key, patch);
    const [oldest] = kept.keys();
    if (kept.size > KEPT_PATCHES && oldest !== undefined) kept.delete(oldest);
  }

  async function build(
    read: () => Promise<PatchRecords | undefined>,
    logger: Logger,
  ): Promise<BuiltPatch | undefined> {
    const started = performance.now();
    const records = await read();
    if (records === undefined) return undefined;
    // The contract's output, as the API's handler checks and writes it.
    const patch = PatchSchema.parse({ ...records, mediaBase, patchFormat: PATCH_FORMAT });
    const json = ownBytes(Buffer.from(JSON.stringify({ status: 'patch', patch }), 'utf8'));
    const gzip = await ENCODE.gzip(json);
    logger.info(
      {
        editionId: records.editionId,
        since: records.since,
        contentVersion: records.contentVersion,
        jsonBytes: json.length,
        buildMs: Math.round(performance.now() - started),
      },
      'large Patch built',
    );
    // A write since the version was asked is in the Patch, so its ETag is the Patch's own.
    return { etag: patchEtag(records), gzip, jsonLength: json.length };
  }

  /**
   * The large Patch that brings a device at `since` to the content of the
   * ETag, or to one written since: the one kept, or one made of what `read`
   * gives, once for the requests that come together. None once the Edition's
   * content is gone.
   */
  async function built(
    since: number,
    etag: string,
    read: () => Promise<PatchRecords | undefined>,
    logger: Logger,
  ): Promise<BuiltPatch | undefined> {
    const key = keyOf(since, etag);
    const last = kept.get(key);
    if (last !== undefined) {
      keep(key, last);
      return last;
    }
    let underWay = building.get(key);
    if (underWay === undefined) {
      underWay = inTurn(() => build(read, logger))
        .then((patch) => {
          if (patch !== undefined) keep(keyOf(since, patch.etag), patch);
          return patch;
        })
        .finally(() => building.delete(key));
      building.set(key, underWay);
    }
    return underWay;
  }

  /** The body of the built Patch, compressed when the request accepts it, and its headers. */
  function bodyFor({ gzip, jsonLength }: BuiltPatch, acceptEncoding: string | null) {
    if (encodingFor(acceptEncoding, ['gzip']) === undefined) {
      return {
        headers: { 'content-length': String(jsonLength) },
        body: streamOf(gzip).pipeThrough(new DecompressionStream('gzip')),
      };
    }
    return {
      headers: { 'content-encoding': 'gzip', 'content-length': String(gzip.length) },
      body: streamOf(gzip),
    };
  }

  return { has: (since: number, etag: string) => kept.has(keyOf(since, etag)), built, bodyFor };
}

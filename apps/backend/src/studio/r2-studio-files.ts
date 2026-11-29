import type { Clock } from '@slovo/server-core';

import { presignS3Url, r2MediaStore, type R2Config } from '../media/media-store';
import type { StudioFiles } from './studio-ports';

/** The R2 folder every studio file sits in (spec #2242, decision 20). */
export const STUDIO_FOLDER = 'studio/';

/** How long a presigned URL lives: past the server render's 10 minutes and a long download. */
export const PRESIGNED_SECONDS = 60 * 60;

const REQUEST_TIMEOUT_MS = 60_000;

/** A key under `studio/` with no empty, `.` or `..` segment. */
function isStudioKey(key: string): boolean {
  if (!key.startsWith(STUDIO_FOLDER)) return false;
  return key
    .slice(STUDIO_FOLDER.length)
    .split('/')
    .every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

/**
 * The studio's files in the Media Store's R2 bucket, under `studio/` only:
 * signed requests through R2's S3 API, and presigned URLs for
 * `studio-render`'s upload and the browser's reads.
 */
export function r2StudioFiles(
  config: R2Config,
  {
    clock,
    fetch: send = fetch,
    timeoutMs = REQUEST_TIMEOUT_MS,
  }: { clock: Clock; fetch?: typeof fetch; timeoutMs?: number },
): StudioFiles {
  const store = r2MediaStore(config, { clock, fetch: send, timeoutMs });
  const credentials = { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey };
  const urlOf = (key: string) =>
    new URL(`https://${config.accountId}.r2.cloudflarestorage.com/${config.bucket}/${key}`);

  /** Rejects before any request for a key outside `studio/`. */
  const checked = <T>(key: string, run: () => Promise<T>): Promise<T> =>
    isStudioKey(key)
      ? run()
      : Promise.reject(new Error(`a studio file's key must be under ${STUDIO_FOLDER}: ${key}`));

  const presign = (method: 'GET' | 'PUT', key: string) =>
    checked(key, () =>
      Promise.resolve(
        presignS3Url({
          method,
          url: urlOf(key),
          region: 'auto',
          credentials,
          now: clock.now(),
          expiresSeconds: PRESIGNED_SECONDS,
        }).toString(),
      ),
    );

  return {
    put: (key, file) => checked(key, () => store.put(key, file.bytes, file.mime)),
    delete: (key) => checked(key, () => store.delete(key)),
    get: (key) =>
      checked(key, async () => {
        const response = await send(await presign('GET', key), {
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (response.status === 404) return undefined;
        if (!response.ok) throw new Error(`R2 GET ${key} answered ${String(response.status)}`);
        return {
          bytes: new Uint8Array(await response.arrayBuffer()),
          mime: response.headers.get('content-type') ?? 'application/octet-stream',
        };
      }),
    uploadUrl: (key) => presign('PUT', key),
    readUrl: (key) => presign('GET', key),
  };
}

import { NoAnswerError } from '@slovo/contracts/api';
import type { MediaFetcher, Schedule } from '@slovo/core';

import { REQUEST_TIMEOUT } from '../api';

/** `fetch` as the media fetcher uses it: a GET of a URL that the signal can abort. */
export type MediaFetch = (
  url: string,
  init: { signal: AbortSignal },
) => Promise<Pick<Response, 'ok' | 'status' | 'arrayBuffer'>>;

/**
 * Downloads a Media Store file whole over `fetch`; a failed response rejects.
 * A download with no whole file after `REQUEST_TIMEOUT`, as on a weak network,
 * is aborted and fails as `NoAnswerError`, so the Core reads the file as
 * absent instead of waiting for the system's minute, as the backend does.
 */
export function createMediaFetcher({
  fetch,
  schedule,
}: {
  fetch: MediaFetch;
  schedule: Schedule;
}): MediaFetcher {
  return {
    download(url) {
      return new Promise<Uint8Array>((resolve, reject) => {
        const controller = new AbortController();
        const cancel = schedule(() => {
          controller.abort();
          reject(new NoAnswerError(REQUEST_TIMEOUT));
        }, REQUEST_TIMEOUT);
        const whole = async () => {
          const response = await fetch(url, { signal: controller.signal });
          if (!response.ok)
            throw new Error(`The download of ${url} answered ${String(response.status)}`);
          return new Uint8Array(await response.arrayBuffer());
        };
        whole().finally(cancel).then(resolve, reject);
      });
    },
  };
}

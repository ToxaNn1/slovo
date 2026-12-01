import {
  FreestyleStillsSchema,
  STILLS_PATH,
  STUDIO_RENDER_SECRET_HEADER,
  type FreestyleStillsAsk,
  type RenderJob,
} from '@slovo/contracts/studio';

import type { RenderService } from '../studio-ports';

/** The path of `studio-render` that takes a job. */
export const JOBS_PATH = '/jobs';

/** How long the backend waits for a sleeping `studio-render` to wake and take the job. */
const WAKE_MS = 60_000;

/**
 * How long stills may take: a wake, the first bundle, the asks queued before
 * them on `studio-render` and five frames. Just under the 300 s Node's fetch
 * waits for an answer's headers at most.
 */
const STILLS_MS = 290_000;

/** The `message` of a refusal from `studio-render`, if it gave one. */
async function reasonOf(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => undefined);
  if (typeof body !== 'object' || body === null || !('message' in body)) return '';
  return typeof body.message === 'string' && body.message !== '' ? `: ${body.message}` : '';
}

/**
 * The `studio-render` service on Railway (`STUDIO_RENDER_URL`), woken over
 * HTTP with the shared secret. It rejects unless the service took the job.
 */
export function httpRenderService(
  baseUrl: string,
  secret: string,
  fetcher: typeof fetch = fetch,
): RenderService {
  return {
    async start(job: RenderJob) {
      const response = await fetcher(new URL(JOBS_PATH, baseUrl), {
        method: 'POST',
        headers: { 'content-type': 'application/json', [STUDIO_RENDER_SECRET_HEADER]: secret },
        body: JSON.stringify(job),
        signal: AbortSignal.timeout(WAKE_MS),
      });
      if (response.status !== 202)
        throw new Error(`studio-render answered ${String(response.status)}`);
    },

    async stills(freestyle, frames) {
      const ask: FreestyleStillsAsk = { freestyle, frames: [...frames] };
      const response = await fetcher(new URL(STILLS_PATH, baseUrl), {
        method: 'POST',
        headers: { 'content-type': 'application/json', [STUDIO_RENDER_SECRET_HEADER]: secret },
        body: JSON.stringify(ask),
        signal: AbortSignal.timeout(STILLS_MS),
      });
      if (!response.ok)
        throw new Error(
          `studio-render answered ${String(response.status)}${await reasonOf(response)}`,
        );
      const { stills } = FreestyleStillsSchema.parse(await response.json());
      return stills.map((still) => new Uint8Array(Buffer.from(still, 'base64')));
    },
  };
}

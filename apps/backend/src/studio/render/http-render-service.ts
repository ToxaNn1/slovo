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

/** How long stills may take: a wake, the first bundle and five frames. */
const STILLS_MS = 180_000;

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
      if (!response.ok) throw new Error(`studio-render answered ${String(response.status)}`);
      const { stills } = FreestyleStillsSchema.parse(await response.json());
      return stills.map((still) => new Uint8Array(Buffer.from(still, 'base64')));
    },
  };
}

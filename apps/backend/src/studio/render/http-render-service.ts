import {
  FreestyleStillsSchema,
  POST_STILLS_PATH,
  PostStillsSchema,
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

/** The first wait before asking a waking service again; each next one doubles, up to the cap. */
const FIRST_RETRY_MS = 1_000;
const MAX_RETRY_MS = 10_000;

/** The time the retries read and wait on; injected in tests. */
export interface RenderClock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

const realClock: RenderClock = {
  now: () => Date.now(),
  sleep: (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
};

/**
 * `fetch` rejects with a `TypeError` when no connection was made: Railway
 * refuses one while the slept service wakes. A timeout or an answer is not one.
 */
const noConnection = (cause: unknown) => cause instanceof TypeError;

/**
 * Posts `body` to `url`, asking again with a growing wait while the service
 * cannot be reached, until `budgetMs` from the first ask runs out.
 */
async function postUntilAwake(
  url: URL,
  secret: string,
  body: unknown,
  budgetMs: number,
  fetcher: typeof fetch,
  clock: RenderClock,
): Promise<Response> {
  const deadline = clock.now() + budgetMs;
  let wait = FIRST_RETRY_MS;
  for (;;) {
    try {
      return await fetcher(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', [STUDIO_RENDER_SECRET_HEADER]: secret },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(Math.max(1, deadline - clock.now())),
      });
    } catch (cause) {
      const left = deadline - clock.now();
      if (!noConnection(cause) || left <= 0) throw cause;
      await clock.sleep(Math.min(wait, left));
      wait = Math.min(wait * 2, MAX_RETRY_MS);
      if (clock.now() >= deadline) throw cause;
    }
  }
}

/**
 * The `studio-render` service on Railway (`STUDIO_RENDER_URL`), woken over
 * HTTP with the shared secret. It rejects unless the service took the job.
 * The service sleeps when idle, and the first ask after a sleep finds no
 * connection: both calls ask again until their time to wake runs out.
 */
export function httpRenderService(
  baseUrl: string,
  secret: string,
  fetcher: typeof fetch = fetch,
  clock: RenderClock = realClock,
): RenderService {
  return {
    async start(job: RenderJob) {
      const url = new URL(JOBS_PATH, baseUrl);
      const response = await postUntilAwake(url, secret, job, WAKE_MS, fetcher, clock);
      if (response.status !== 202)
        throw new Error(`studio-render answered ${String(response.status)}`);
    },

    async stills(freestyle, frames) {
      const ask: FreestyleStillsAsk = { freestyle, frames: [...frames] };
      const url = new URL(STILLS_PATH, baseUrl);
      const response = await postUntilAwake(url, secret, ask, STILLS_MS, fetcher, clock);
      if (!response.ok)
        throw new Error(
          `studio-render answered ${String(response.status)}${await reasonOf(response)}`,
        );
      const { stills } = FreestyleStillsSchema.parse(await response.json());
      return stills.map((still) => new Uint8Array(Buffer.from(still, 'base64')));
    },

    async postStills(carousel) {
      const url = new URL(POST_STILLS_PATH, baseUrl);
      const response = await postUntilAwake(url, secret, carousel, STILLS_MS, fetcher, clock);
      if (!response.ok)
        throw new Error(
          `studio-render answered ${String(response.status)}${await reasonOf(response)}`,
        );
      const { stills } = PostStillsSchema.parse(await response.json());
      return stills.map((still) => new Uint8Array(Buffer.from(still, 'base64')));
    },
  };
}

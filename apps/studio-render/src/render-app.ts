import { timingSafeEqual } from 'node:crypto';

import {
  FreestyleStillsAskSchema,
  POST_STILLS_PATH,
  type PostStills,
  type WordPostCarousel,
  WordPostCarouselSchema,
  RenderJobSchema,
  STILLS_PATH,
  STUDIO_RENDER_SECRET_HEADER,
  type RenderCallback,
  type FreestyleJob,
  type FreestyleStills,
  type FreestyleVideo,
  type OverlayJob,
  type RenderJob,
  type ScenarioJob,
} from '@slovo/contracts/studio';
import { Hono } from 'hono';

/** The health path Railway checks; it wakes the sleeping service too. */
export const HEALTH_PATH = '/health';

/** The path the backend posts a job to. */
export const JOBS_PATH = '/jobs';

/** A finished video. */
export interface RenderedVideo {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly seconds: number;
}

/** What a job renders: a Scenario, an uploaded video with our overlay (#2255) or a free-style video (#2256). */
export type RenderPiece =
  | Pick<ScenarioJob, 'scenario' | 'size' | 'music'>
  | Pick<OverlayJob, 'overlay' | 'source' | 'size'>
  | Pick<FreestyleJob, 'freestyle'>;

/** The piece of a job, its kind told apart by its strict shape. */
function pieceOf(job: RenderJob): RenderPiece {
  if ('overlay' in job) return { overlay: job.overlay, source: job.source, size: job.size };
  if ('freestyle' in job) return { freestyle: job.freestyle };
  return { scenario: job.scenario, size: job.size, music: job.music };
}

/** What turns a job into an MP4: Remotion with ffmpeg on Railway, a fake in tests. */
export interface Renderer {
  render(
    job: RenderPiece,
    onProgress: (progress: number) => void,
    signal: AbortSignal,
  ): Promise<RenderedVideo>;
}

/** What draws single frames of a free-style video, for the backend's self-review: JPEGs, in order. */
export interface StillRenderer {
  stills(video: FreestyleVideo, frames: readonly number[]): Promise<Uint8Array[]>;
}

/** What draws the slides of a «Пост» carousel: PNGs, in order. */
export interface PostStillRenderer {
  postStills(carousel: WordPostCarousel): Promise<Uint8Array[]>;
}

export interface RenderAppOptions {
  /** The shared secret of `STUDIO_RENDER_SECRET`; without it no job is taken. */
  readonly secret: string | undefined;
  readonly renderer: Renderer;
  /** Without it the service draws no stills. */
  readonly stills?: StillRenderer | undefined;
  /** Without it the service draws no «Пост» slides. */
  readonly postStills?: PostStillRenderer | undefined;
  readonly fetch?: typeof fetch;
}

/** A progress report goes out once the render moved on by this much. */
const PROGRESS_STEP = 0.1;

function isSecret(given: string | undefined, secret: string): boolean {
  if (given === undefined) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

const seconds = (since: number) => ((Date.now() - since) / 1000).toFixed(1);

/** A line in the service's log on Railway. */
const log = (line: string) => {
  process.stdout.write(`${line}\n`);
};

const messageOf = (cause: unknown) =>
  (cause instanceof Error ? cause.message : String(cause)).slice(0, 600);

/**
 * The HTTP API of `studio-render` (spec #2242, ADR 0219). It keeps no state:
 * the backend owns the queue and every guard. A job renders at once, the MP4
 * goes to the upload URL and the outcome to the callback URL. A new job
 * stops the one before, which the backend gave up on.
 */
export function createRenderApp({
  secret,
  renderer,
  stills,
  postStills,
  fetch: fetcher = fetch,
}: RenderAppOptions) {
  let current: { controller: AbortController; done: Promise<void> } | undefined;
  /** The ask of stills in hand: the next one waits for it, so Chromes never pile up. */
  let drawing: Promise<unknown> = Promise.resolve();

  /** Draws one ask of stills or slides after those before it, and logs what it took. */
  function oneAtATime(what: string, draw: () => Promise<Uint8Array[]>): Promise<Uint8Array[]> {
    const turn = drawing.then(async () => {
      const started = Date.now();
      try {
        const drawn = await draw();
        log(`${what}: ${String(drawn.length)} drawn in ${seconds(started)} s`);
        return drawn;
      } catch (cause) {
        log(`${what}: failed after ${seconds(started)} s: ${messageOf(cause)}`);
        throw cause;
      }
    });
    drawing = turn.catch(() => undefined);
    return turn;
  }

  async function report(job: RenderJob, outcome: RenderCallback['outcome']) {
    if (secret === undefined) return;
    const callback: RenderCallback = { renderId: job.renderId, outcome };
    await fetcher(job.callbackUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [STUDIO_RENDER_SECRET_HEADER]: secret },
      body: JSON.stringify(callback),
    }).catch(() => undefined);
  }

  async function run(job: RenderJob, signal: AbortSignal) {
    // Read anew at each step: the next job may stop this one at any await.
    const stopped = () => signal.aborted;
    let reported = 0;
    try {
      const video = await renderer.render(
        pieceOf(job),
        (progress) => {
          if (progress - reported < PROGRESS_STEP || progress >= 1) return;
          reported = progress;
          void report(job, { status: 'progress', progress });
        },
        signal,
      );
      if (stopped()) return;
      const upload = await fetcher(job.uploadUrl, {
        method: 'PUT',
        headers: { 'content-type': 'video/mp4' },
        body: video.bytes,
      });
      if (!upload.ok) throw new Error(`the upload answered ${String(upload.status)}`);
      if (stopped()) return;
      await report(job, {
        status: 'done',
        seconds: video.seconds,
        bytes: video.bytes.byteLength,
      });
    } catch (cause) {
      if (stopped()) return;
      await report(job, { status: 'failed', error: messageOf(cause) });
    }
  }

  const app = new Hono()
    .get(HEALTH_PATH, (c) => c.json({ status: 'ok' }))
    .post(JOBS_PATH, async (c) => {
      if (secret === undefined) return c.json({ code: 'NOT_CONFIGURED' }, 503);
      if (!isSecret(c.req.header(STUDIO_RENDER_SECRET_HEADER), secret))
        return c.json({ code: 'UNAUTHORIZED' }, 401);
      const read = RenderJobSchema.safeParse(await c.req.json().catch(() => undefined));
      if (!read.success) return c.json({ code: 'BAD_REQUEST' }, 400);
      current?.controller.abort();
      const controller = new AbortController();
      current = { controller, done: run(read.data, controller.signal) };
      return c.json({ renderId: read.data.renderId }, 202);
    })
    // Stills are drawn beside any job in hand, one ask at a time, and answered: nothing is uploaded.
    .post(STILLS_PATH, async (c) => {
      if (secret === undefined || stills === undefined)
        return c.json({ code: 'NOT_CONFIGURED' }, 503);
      if (!isSecret(c.req.header(STUDIO_RENDER_SECRET_HEADER), secret))
        return c.json({ code: 'UNAUTHORIZED' }, 401);
      const read = FreestyleStillsAskSchema.safeParse(await c.req.json().catch(() => undefined));
      if (!read.success) return c.json({ code: 'BAD_REQUEST' }, 400);
      try {
        const drawn = await oneAtATime('stills', () =>
          stills.stills(read.data.freestyle, read.data.frames),
        );
        const answer: FreestyleStills = {
          stills: drawn.map((jpeg) => Buffer.from(jpeg).toString('base64')),
        };
        return c.json(answer);
      } catch (cause) {
        return c.json({ code: 'STILLS_FAILED', message: messageOf(cause) }, 502);
      }
    })
    // A carousel's slides take the same turn as the stills: one Chrome at a time.
    .post(POST_STILLS_PATH, async (c) => {
      if (secret === undefined || postStills === undefined)
        return c.json({ code: 'NOT_CONFIGURED' }, 503);
      if (!isSecret(c.req.header(STUDIO_RENDER_SECRET_HEADER), secret))
        return c.json({ code: 'UNAUTHORIZED' }, 401);
      const read = WordPostCarouselSchema.safeParse(await c.req.json().catch(() => undefined));
      if (!read.success) return c.json({ code: 'BAD_REQUEST' }, 400);
      try {
        const drawn = await oneAtATime('post', () => postStills.postStills(read.data));
        const answer: PostStills = {
          stills: drawn.map((png) => Buffer.from(png).toString('base64')),
        };
        return c.json(answer);
      } catch (cause) {
        return c.json({ code: 'STILLS_FAILED', message: messageOf(cause) }, 502);
      }
    })
    .notFound((c) => c.json({ code: 'NOT_FOUND' }, 404));

  return {
    app,
    /** Resolves once the job in hand ended, for tests. */
    idle: () => current?.done ?? Promise.resolve(),
  };
}
